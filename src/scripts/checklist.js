import { $, $$ } from './ui.js';
const boxes = $$('.check input'),
  boxKey = 'mk-skipflege-v1';
let rememberCheck = true;
try {
  const remembered = JSON.parse(localStorage.getItem(boxKey) || '[]');
  boxes.forEach((box, i) => (box.checked = remembered[i] === true));
} catch {
  rememberCheck = false;
}
function updateChecks(write = true) {
  const checks = boxes.map((el) => el.checked),
    count = checks.filter(Boolean).length;
  if (write)
    try {
      if (count) localStorage.setItem(boxKey, JSON.stringify(checks));
      else localStorage.removeItem(boxKey);
    } catch {
      rememberCheck = false;
    }
  $('.check progress').value = count;
  $('#checked').textContent =
    count === checks.length ? 'Alles erledigt!' : count + ' von ' + checks.length + ' erledigt';
  $('#check-store').textContent = rememberCheck
    ? 'Deine Häkchen bleiben in diesem Browser gespeichert.'
    : 'Deine Häkchen bleiben in dieser Sitzung erhalten.';
  $('#clear-check').disabled = count === 0;
}
$('#clear-check').onclick = () => {
  boxes.forEach((b) => (b.checked = false));
  updateChecks();
  boxes[0].focus({ preventScroll: true });
};
boxes.forEach((b) => (b.onchange = () => updateChecks()));
updateChecks(false);
