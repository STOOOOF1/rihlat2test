// رحلة النور — نقطة الدخول
import './ui/style.css';
import { Game } from './game/game.js';
import { openRecitation } from './recite/dialog.js';

const recite = document.getElementById('bootrecite');
recite.onclick = () => openRecitation();
const prayer = document.getElementById('bootprayer');
prayer.onclick = () => openRecitation(undefined, { prayer: true });

const game = new Game();
game.init().catch((e) => {
  console.error(e);
  const t = document.getElementById('boottxt');
  prayer.hidden = recite.hidden;
  if (t) t.textContent = recite.hidden ? 'تعذّر تشغيل اللعبة: ' + (e && e.message ? e.message : e)
    : 'تعذّر تشغيل الرسوم ثلاثية الأبعاد (WebGL). يمكنك فتح ركن التسميع.';
});
