(() => {
  const display = document.getElementById('visitor-count');
  const status = document.getElementById('visitor-count-status');
  const buttons = [...document.querySelectorAll('[data-view-type]')];
  let counts = { all: 3000, unique: 3000 };
  let selected = 'all';
  let available = true;

  function render() {
    if (!display) return;
    if (!available) {
      display.replaceChildren();
      const message = document.createElement('span');
      message.className = 'visitor-count-error';
      message.textContent = 'Counter unavailable';
      display.append(message);
      status.textContent = 'Counter unavailable';
      return;
    }
    const digits = String(counts[selected]).split('');
    const previous = [...display.querySelectorAll('.visitor-digit-value')].map(item => item.textContent);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    display.replaceChildren(...digits.map((digit, index) => {
      const tile = document.createElement('span');
      tile.className = 'visitor-digit';
      const value = document.createElement('span');
      value.className = 'visitor-digit-value';
      value.textContent = digit;
      tile.append(value);
      if (!reducedMotion && previous[index] !== undefined && previous[index] !== digit && value.animate) {
        value.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 320, easing: 'ease-out' });
      }
      return tile;
    }));
    status.textContent = `${new Intl.NumberFormat('en-IN').format(counts[selected])} ${selected === 'all' ? 'all' : 'unique'} views`;
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.viewType;
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    render();
  }));
  render();

  fetch('./api/visitor-count.php', {
    method: 'POST', headers: { 'X-Yugantar-Visit': '1' }, credentials: 'same-origin', cache: 'no-store'
  }).then(response => {
    if (!response.ok) throw new Error('Counter unavailable');
    return response.json();
  }).then(data => {
    if (!Number.isSafeInteger(data.all) || !Number.isSafeInteger(data.unique) || data.unique < 3000 || data.all < data.unique) {
      throw new Error('Invalid counts');
    }
    counts = data;
    render();
  }).catch(() => {
    available = false;
    render();
  });
})();
