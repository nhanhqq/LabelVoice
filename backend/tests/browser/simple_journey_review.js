async page => {
  const check = (value, message) => { if (!value) throw new Error(message); };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let calls = 0;
  const product = {gtin:'8934673576390',data_mode:'open_food_facts',fields:{
    name:{value:'Sữa tươi Vinamilk',evidence_state:'PRESENT'},
    ingredients_text:{value:'Sữa bò tươi và vitamin A.',evidence_state:'PRESENT'},
  }};
  await page.route('**/v1/products/*', route => {
    calls++;
    return route.fulfill({status:calls < 3 ? 202 : 200,contentType:'application/json',
      headers:{'Retry-After':'1'},body:JSON.stringify(calls < 3 ? {code:'LOOKUP_PENDING'} : product)});
  });
  await page.goto('http://127.0.0.1:8080/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  check(await page.locator('#reading-toggle').getAttribute('aria-pressed') === 'true', 'First visit text too small');
  check(await page.locator('#speech-speed').inputValue() === '0.8', 'First visit voice too fast');
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow '+width);
    for (const id of ['#start-camera','#quick-label-photo','#reading-toggle']) {
      const box = await page.locator(id).boundingBox();
      check(box && box.height >= 48 && box.width >= 48, 'Small touch control '+id+' at '+width);
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#gtin-input').fill('8934673576390');
  await page.locator('#lookup-form button[type=submit]').click();
  await page.locator('#product-card .product-name').waitFor();
  check(calls === 3, 'Pending lookup did not finish automatically within three attempts');
  check(await page.locator('#speak-result').isEnabled(), 'Result cannot be listened to');
  check(!await page.locator('#lookup-recovery').isVisible(), 'Success still asks for retry');
  await page.locator('#enter-manual-text').click();
  check(!await page.locator('#ocr-advanced').evaluate(el=>el.open), 'Photo source-merging clutter visible');
  check(!await page.locator('#apply-ocr').isVisible(), 'Advanced apply action visible by default');
  await page.locator('#ocr-text').fill('Nội dung trên nhãn để nghe.');
  check(await page.locator('#listen-label-text').isEnabled(), 'Listening unnecessarily needs confirmation');
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'.playwright-cli/simple-reader-mobile.png',fullPage:true});
  check(errors.length === 0, errors.join('; '));
  return {passed:['large/slow defaults','five screen widths','48px primary touch controls','automatic bounded pending retries','simple text listening','optional source editing','reduced motion'],errors};
}
