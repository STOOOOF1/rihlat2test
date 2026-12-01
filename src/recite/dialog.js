import { toAr } from '../core/utils.js';

const ASSETS = './dist/recite/';
const SURAHS = [[1, 'الفاتحة'], [112, 'الإخلاص'], [113, 'الفلق'], [114, 'الناس']];

export function openRecitation(onClose = () => {}, { prayer = false } = {}) {
  let readingFatihah = prayer;
  const dialog = document.createElement('dialog');
  dialog.className = 'glass recite-dialog';
  dialog.setAttribute('aria-labelledby', 'recite-title');
  dialog.innerHTML = `
    <header class="phead">
      <h2 class="ptitle" id="recite-title">${prayer ? 'القراءة في الصلاة' : 'ركن التسميع'}</h2>
      <button type="button" class="pclose" data-close aria-label="${prayer ? 'إغلاق تدريب الصلاة' : 'إغلاق ركن التسميع'}">✕</button>
    </header>
    <p data-instruction>${prayer ? 'بعد تكبيرة الإحرام نقرأ الفاتحة ونحن قائمون إن استطعنا. تدرّب على تسميعها هنا.' : 'اختر سورة وسمّعها من حفظك.'}</p>
    <label class="recite-field">السورة
      <select autofocus>${SURAHS.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select>
    </label>
    <details hidden>
      <summary>عرض نص السورة</summary>
      <p class="recite-text"></p>
    </details>
    <section class="recite-review" hidden aria-labelledby="recite-review-title">
      <h3 id="recite-review-title">الآيات المطلوب مراجعتها</h3>
      <p class="recite-text" data-review-text></p>
    </section>
    <label class="recite-field recite-level" hidden>مستوى صوت الميكروفون <meter min="0" max="1" value="0"></meter></label>
    <p class="recite-matched" hidden></p>
    <p class="recite-status" role="status"></p>
    <div class="btnrow">
      <button type="button" class="primary" data-load>تحميل محرك التسميع</button>
      <button type="button" class="primary" data-start hidden>ابدأ التسميع</button>
      <button type="button" class="primary" data-stop hidden>انتهيت</button>
      <button type="button" class="ghost" data-reset hidden>إعادة السورة من البداية</button>
      <button type="button" class="ghost" data-parent hidden>سمّعت لوالدي أو معلّمي</button>
      ${prayer ? '<button type="button" class="ghost" data-continue>متابعة دون تسميع</button>' : ''}
    </div>
    <footer>يُحلَّل الصوت على جهازك دون حفظه أو إرساله. النتيجة تقريبية ولا تشمل التجويد. المحرّك <a href="https://tilawa.dev/" target="_blank" rel="noopener noreferrer">Tilawa</a>، والنموذج <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. نص القرآن من <a href="https://tanzil.net/" target="_blank" rel="noopener noreferrer">مشروع تنزيل</a>.</footer>`;

  const select = dialog.querySelector('select');
  const details = dialog.querySelector('details');
  const passage = dialog.querySelector('.recite-text');
  const status = dialog.querySelector('[role="status"]');
  const loadButton = dialog.querySelector('[data-load]');
  const startButton = dialog.querySelector('[data-start]');
  const stopButton = dialog.querySelector('[data-stop]');
  const parentButton = dialog.querySelector('[data-parent]');
  const continueButton = dialog.querySelector('[data-continue]');
  const meter = dialog.querySelector('meter');
  const matched = dialog.querySelector('.recite-matched');
  const review = dialog.querySelector('.recite-review');
  const reviewText = review.querySelector('[data-review-text]');
  const resetButton = dialog.querySelector('[data-reset]');
  const controller = new AbortController();
  let importRetries = 0;
  let engine, reciter, challenge, attempt;

  function setPhase(phase, message) {
    const busy = ['loading', 'starting', 'listening', 'checking'].includes(phase);
    select.disabled = readingFatihah || busy;
    loadButton.hidden = phase !== 'initial' && phase !== 'loading';
    loadButton.disabled = phase === 'loading';
    startButton.hidden = phase !== 'ready' || (prayer && !!challenge.passed);
    stopButton.hidden = phase !== 'listening';
    parentButton.hidden = phase !== 'ready' || !!challenge.passed || !challenge.parentOffered;
    meter.parentElement.hidden = phase !== 'listening';
    if (phase !== 'listening') matched.hidden = true;
    resetButton.hidden = phase !== 'ready' || !!challenge.passed || !challenge.todo?.length;
    if (continueButton) {
      continueButton.disabled = busy;
      continueButton.textContent = readingFatihah
        ? (challenge?.passed ? 'تابع إلى سورة قصيرة' : 'متابعة دون تسميع')
        : (challenge?.passed ? 'متابعة درس الصلاة' : 'متابعة الدرس دون تسميع');
    }
    status.textContent = message;
  }

  function chooseSurah() {
    if (!reciter) return;
    const surah = Number(select.value);
    challenge = new engine.Challenge(surah, reciter.counts(surah));
    details.open = false;
    details.hidden = false;
    const words = reciter.words(surah);
    passage.textContent = words.map((_, index) => verseText(words, index + 1)).join(' ');
    showReview();
    startButton.textContent = 'ابدأ التسميع';
    setPhase('ready', 'اضغط «ابدأ التسميع» ثم اسمح باستخدام الميكروفون.');
  }

  function verseText(words, ayah) {
    return `${words[ayah - 1].join(' ')} ﴿${toAr(ayah)}﴾`;
  }

  function showReview() {
    const target = challenge.todo?.length && !challenge.passed ? challenge.next() : null;
    review.hidden = !target;
    if (!target) { reviewText.textContent = ''; return; }
    const words = reciter.words(challenge.surah);
    const verses = target.from === target.to ? [target.to] : [target.from, target.to];
    reviewText.textContent = verses.map((ayah) => verseText(words, ayah)).join(' ');
  }

  async function load() {
    setPhase('loading', 'جارٍ تحميل محرك التسميع…');
    try {
      const moduleURL = new URL(`${ASSETS}engine.js`, document.baseURI);
      if (!engine && importRetries) moduleURL.searchParams.set('retry', importRetries);
      engine ??= await import(moduleURL.href);
      if (controller.signal.aborted) return;
      const loaded = await engine.createReciter(ASSETS, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (dialog.open) status.textContent = progress < 1
            ? `تحميل النموذج ${toAr(Math.round(progress * 100))}٪`
            : 'جارٍ تهيئة المحرك…';
        },
      });
      if (!dialog.open) { await loaded.dispose(); return; }
      reciter = loaded;
      chooseSurah();
      startButton.focus();
    } catch (error) {
      if (!dialog.open) return;
      console.error('Recitation engine failed to load', error);
      if (!engine) importRetries++;
      const message = !engine ? 'تعذّر تنزيل ملفات المحرّك. تحقّق من الاتصال ثم حاول مرة أخرى.'
        : error.message?.includes('onnxruntime') ? 'تعذّر تهيئة نموذج التعرّف في هذا المتصفح. جرّب فتح اللعبة في تبويب مستقل بمتصفح محدّث.'
          : 'تعذّر تحميل نموذج التعرّف. تحقّق من الاتصال ثم حاول مرة أخرى.';
      setPhase('initial', message);
    }
  }

  function abandonAttempt() {
    const current = attempt;
    attempt = null;
    if (!current) return;
    current.session?.dispose();
    if (current.mic) return current.mic.stop().catch(console.error);
    current.prepared?.release();
  }

  async function start() {
    if (attempt) return;
    if (challenge.passed) chooseSurah();
    const current = { take: challenge.next(), samples: 0, audibleSamples: 0 };
    attempt = current;
    meter.value = 0;
    matched.hidden = true;
    details.open = false;
    setPhase('starting', 'جارٍ تشغيل الميكروفون…');
    try {
      current.prepared = engine.prepareMicrophone();
      current.session = reciter.session(current.take, (event) => {
        if (attempt !== current || current.checking || !dialog.open || event.type !== 'position' || event.state !== 'locked') return;
        const position = event.observed[0]?.word;
        if (position?.surah !== current.take.surah || position.ayah < current.take.from || position.ayah > current.take.to) return;
        if (position.ayah <= (current.lastAyah || 0)) return;
        current.lastAyah = position.ayah;
        matched.textContent = `تعرّف المحرّك على قراءةٍ في الآية ${toAr(position.ayah)}.`;
        matched.hidden = !current.mic;
      });
      const mic = await reciter.listen(current.session, {
        prepared: current.prepared,
        onLevel: (db) => {
          if (attempt !== current || !dialog.open) return;
          current.samples++;
          if (db > -50) current.audibleSamples++;
          meter.value = Math.max(0, Math.min(1, (db + 60) / 48));
        },
        onError: (error) => {
          if (attempt !== current || !dialog.open) return;
          console.error('Recitation audio processing failed', error);
          abandonAttempt();
          setPhase('ready', 'تعذّرت معالجة الصوت. حاول مرة أخرى.');
        },
      });
      if (attempt !== current || !dialog.open) { await mic.stop(); return; }
      current.mic = mic;
      const { from, to } = current.take;
      const instruction = !challenge.todo ? 'سمّع السورة كاملة'
        : from === to ? `أعد الآية ${toAr(to)}` : `أعد الآيتين ${toAr(from)} و${toAr(to)}`;
      setPhase('listening', `الميكروفون يعمل الآن. ${instruction}، وانتظر لحظة بعد آخر آية ثم اضغط «انتهيت».`);
      matched.hidden = !current.lastAyah;
      stopButton.focus();
    } catch (error) {
      if (attempt !== current || !dialog.open) return;
      abandonAttempt();
      challenge.apply({ heard: false });
      const denied = error.reason === 'denied' || error.name === 'NotAllowedError';
      setPhase('ready', denied ? 'اسمح باستخدام الميكروفون في إعدادات الموقع ثم حاول مرة أخرى.'
        : 'تعذّر تشغيل الميكروفون. تأكد من توصيله ثم حاول مرة أخرى.');
    }
  }

  async function finish() {
    const current = attempt;
    if (!current?.mic) return;
    current.checking = true;
    setPhase('checking', 'جارٍ التحقّق من التسميع…');
    try {
      await current.mic.stop();
      if (attempt !== current || !dialog.open) return;
      attempt = null;
      const result = challenge.apply(current.take.verdict());
      showReview();
      startButton.textContent = result === 'passed' ? 'سمّع مرة أخرى' : 'حاول مرة أخرى';
      const message = result === 'passed' ? 'ما شاء الله! أتممت تسميع السورة.'
        : result === 'silence' ? audioFeedback(current)
          : `يحتاج المحرّك إلى سماع الآية ${toAr(challenge.todo[0])} مرة أخرى. راجع النص المبيّن ثم ابدأ الإعادة.`;
      setPhase('ready', message);
      (prayer && result === 'passed' ? continueButton : startButton).focus();
    } catch (error) {
      if (attempt !== current || !dialog.open) return;
      console.error('Recitation could not finish', error);
      abandonAttempt();
      setPhase('ready', 'تعذّر إكمال المحاولة. حاول مرة أخرى.');
    }
  }

  function audioFeedback({ samples, audibleSamples }) {
    if (!samples) return 'لم تصل إشارة من الميكروفون. تحقّق من جهاز الإدخال وإعدادات الموقع ثم حاول مرة أخرى.';
    if (audibleSamples < 3) return 'إشارة الميكروفون ضعيفة جدًا. اقترب منه وتحقّق من أن مؤشر الصوت يتحرّك أثناء القراءة.';
    return 'وصل الصوت إلى الميكروفون، لكن المحرّك لم يتعرّف على القراءة. تأكّد من السورة المختارة وابدأ بعد ظهور رسالة تشغيل الميكروفون.';
  }

  function onVisibilityChange() {
    if (!document.hidden || !attempt) return;
    abandonAttempt();
    setPhase('ready', 'توقّف الميكروفون عند مغادرة الصفحة. ابدأ مجددًا عندما تكون جاهزًا.');
  }

  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('close', () => {
    controller.abort();
    const stopped = abandonAttempt();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (reciter) void Promise.resolve(stopped).then(() => reciter.dispose()).catch(console.error);
    dialog.remove();
    onClose();
  }, { once: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  loadButton.onclick = load;
  startButton.onclick = start;
  stopButton.onclick = finish;
  resetButton.onclick = () => { chooseSurah(); startButton.focus(); };
  select.onchange = chooseSurah;
  parentButton.onclick = () => {
    challenge.confirmByParent();
    showReview();
    startButton.textContent = 'سمّع مرة أخرى';
    setPhase('ready', 'أتممت التسميع مع والدك أو معلّمك.');
    (continueButton || startButton).focus();
  };
  const microphoneBlocked = (document.permissionsPolicy || document.featurePolicy)?.allowsFeature('microphone') === false;
  const canRecord = !microphoneBlocked && isSecureContext && location.protocol !== 'file:' && !!navigator.mediaDevices?.getUserMedia;
  const initialStatus = microphoneBlocked ? 'الميكروفون محجوب داخل هذه المعاينة. افتح رابط اللعبة في تبويب مستقل.'
    : canRecord ? 'يحتاج أول تحميل إلى نحو ٤٠ ميغابايت.'
      : 'يحتاج التسميع إلى متصفح يدعم الميكروفون ورابط آمن (HTTPS أو localhost).';
  if (continueButton) {
    continueButton.onclick = () => {
      if (!readingFatihah) { dialog.close(); return; }
      readingFatihah = false;
      dialog.querySelector('[data-instruction]').textContent = 'في الركعتين الأوليين يمكن قراءة سورة قصيرة بعد الفاتحة. اختر سورة للتدرّب عليها قبل الركوع.';
      select.options[0].remove();
      select.value = '112';
      if (reciter) chooseSurah();
      else { setPhase('initial', initialStatus); loadButton.disabled = !canRecord; }
      select.focus();
    };
  }
  setPhase('initial', initialStatus);
  loadButton.disabled = !canRecord;
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
