<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function visitorResponse(int $status, array $data): void {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

// A custom header prevents cross-site HTML forms from incrementing the count.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') visitorResponse(405, ['error' => 'POST required']);
if (($_SERVER['HTTP_X_YUGANTAR_VISIT'] ?? '') !== '1' ||
    (isset($_SERVER['HTTP_SEC_FETCH_SITE']) && $_SERVER['HTTP_SEC_FETCH_SITE'] !== 'same-origin')) {
    visitorResponse(403, ['error' => 'Same-origin request required']);
}

try {
    // This directory sits alongside public_html on Hostinger.
    $directory = dirname(__DIR__, 2) . '/private';
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('Storage unavailable');
    }
    $file = fopen($directory . '/yugantar-visitors.txt', 'c+');
    if (!$file || !flock($file, LOCK_EX)) throw new RuntimeException('Counter unavailable');
    $raw = trim((string) stream_get_contents($file));
    // Preserve the previous single counter when upgrading an existing installation.
    if ($raw === '' || ctype_digit($raw)) {
        $initial = $raw === '' ? 3000 : max(3000, (int) $raw);
        $counts = ['all' => $initial, 'unique' => $initial];
    } else {
        $counts = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($counts) || !is_int($counts['all'] ?? null) || !is_int($counts['unique'] ?? null) ||
            $counts['unique'] < 3000 || $counts['all'] < $counts['unique']) {
            throw new RuntimeException('Invalid counter storage');
        }
    }
    $bot = preg_match('/bot|crawler|spider|slurp|headless/i', $_SERVER['HTTP_USER_AGENT'] ?? '') === 1;
    if (!$bot) {
        $counts['all']++;
        if (($_COOKIE['yugantar_seen'] ?? '') !== '1') {
            $counts['unique']++;
            setcookie('yugantar_seen', '1', [
                'expires' => time() + 365 * 86400,
                'path' => '/',
                'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
        }
        $encoded = json_encode($counts, JSON_THROW_ON_ERROR);
        if (!rewind($file) || !ftruncate($file, 0) || fwrite($file, $encoded) !== strlen($encoded) || !fflush($file)) {
            throw new RuntimeException('Counter write failed');
        }
    }
    flock($file, LOCK_UN);
    fclose($file);
    visitorResponse(200, $counts);
} catch (Throwable $error) {
    error_log('YUGANTAR visitor counter: ' . $error->getMessage());
    visitorResponse(503, ['error' => 'Counter unavailable']);
}
