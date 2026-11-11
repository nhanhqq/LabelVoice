async page => {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  await page.addInitScript(() => {
    window.reviewSpeech = { spoken: [], pauses: 0, resumes: 0 };
    window.SpeechSynthesisUtterance = function(text) { this.text = text; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ lang: 'vi-VN', name: 'Review Vietnamese' }],
      cancel: () => {},
      speak: utterance => { window.reviewSpeech.spoken.push({text: utterance.text, rate: utterance.rate}); utterance.onstart?.(); },
      pause: () => window.reviewSpeech.pauses++,
      resume: () => window.reviewSpeech.resumes++,
    }});
  });
  await page.route('**/v1/speech', route => route.fulfill({status: 503, contentType:'application/json', body:'{}'}));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:8080/');
  await page.evaluate(() => { localStorage.removeItem('labelvoice.large-text'); localStorage.removeItem('labelvoice.speech-speed'); });
  await page.reload();
  await page.setViewportSize({width:1280,height:900});
  check(await page.locator('body').evaluate(el=>el.classList.contains('reading-mode')), 'Large text is not the default');
  check(await page.locator('#speech-speed').inputValue()==='0.8', 'Slow voice is not the default');
  await page.locator('#reading-toggle').click();
  await page.locator('#reading-toggle').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  check(await page.locator('#speech-speed').evaluate(el=>el===document.activeElement),'Keyboard cannot reach speed');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Desktop overflow');
  await page.locator('#speech-speed').selectOption('0.8');
  await page.reload();
  check(await page.locator('body').evaluate(el => el.classList.contains('reading-mode')), 'Large text was not remembered');
  check(await page.locator('#speech-speed').inputValue() === '0.8', 'Speed was not remembered');
  await page.locator('#enter-manual-text').click();
  await page.locator('#ocr-text').fill('Thành phần: sữa bò và vitamin A.');
  await page.locator('#listen-label-text').click();
  await page.waitForFunction(() => window.reviewSpeech.spoken.length === 1);
  check(await page.locator('#gtin-input').inputValue() === '', 'OCR unexpectedly required a barcode');
  check(await page.evaluate(() => window.reviewSpeech.spoken[0].rate === 0.8), 'Device speed not applied');
  await page.locator('#pause-speech').click();
  check(await page.locator('#pause-speech').textContent() === 'Đọc tiếp', 'Pause action missing');
  await page.locator('#pause-speech').click();
  check(await page.evaluate(() => window.reviewSpeech.pauses === 1 && window.reviewSpeech.resumes === 1), 'Pause/resume did not reach voice');
  await page.locator('#repeat-speech').click();
  await page.waitForFunction(() => window.reviewSpeech.spoken.length === 2);
  await page.locator('#stop-speech').click();
  await page.locator('#gtin-input').fill('8934673576390');
  await page.locator('#lookup-form').evaluate(el => el.requestSubmit());
  await page.locator('article[data-field="ingredients_text"]').waitFor();
  const ingredient = page.locator('[data-field="ingredients_text"] .evidence-value').first();
  check((await ingredient.textContent()).includes('99,7%'), 'Wrong milk percentage in summary');
  check(!(await ingredient.textContent()).includes('460(i)'), 'Technical codes leaked into default summary');
  check(await page.locator('#product-card [data-field="allergens"]').count() === 0, 'Empty allergen card shown');
  check(await page.locator('#result-section').evaluate(el => !!(el.compareDocumentPosition(document.querySelector('.tools-section')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'Results below optional tools');
  check(!await page.locator('.additional-tools').evaluate(el => el.open), 'Optional tools expanded by default');
  check(!await page.locator('#watch-form').isVisible(), 'Watch tools leaked out of collapsed section');
  check(!await page.locator('#history-opt-in').isVisible(), 'History leaked out of collapsed section');
  await page.locator('.additional-tools > summary').click();
  check(await page.locator('#watch-form').isVisible(), 'Cannot reach optional tools');
  await page.locator('.additional-tools > summary').click();
  await page.setViewportSize({width:375,height:812});
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow on narrow screen');
  check(errors.length === 0, 'Browser errors: '+errors.join('; '));
  await page.screenshot({path:'.playwright-cli/elderly-mobile.png',fullPage:true});
  return {passed: ['remember text and speed','OCR speech without barcode','device pause/resume/repeat','milk percentage','hide unknown fields','result order','optional tools collapsed','375px layout'], browserErrors:errors};
}
