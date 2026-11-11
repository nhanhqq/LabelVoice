async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 await page.goto('http://127.0.0.1:8080/');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluate(()=>{window.photoOpenCount=0;document.querySelector('#label-image').click=()=>window.photoOpenCount++;});
 await page.locator('#quick-label-photo').click();await page.locator('#choose-label-image').click();
 check(await page.evaluate(()=>photoOpenCount===2),'Photo chooser buttons not connected');
 await page.evaluate(()=>{window.readingReview=[];LabelVoiceSpeech.speak=text=>readingReview.push(text);});
 await page.locator('#gtin-input').fill('8934673576390');await page.locator('#lookup-form').evaluate(el=>el.requestSubmit());
 await page.locator('article[data-field=ingredients_text]').waitFor();
 await page.locator('#speak-result').click();
 check(await page.evaluate(()=>readingReview.at(-1).includes('99,7')),'Summary used wrong milk percentage');
 check(!await page.evaluate(()=>readingReview.at(-1).includes('460(i)')),'Summary speaks raw additive suffix');
 for(const button of await page.locator('#product-card .feature-speak').all()){
  const before=await page.evaluate(()=>readingReview.length);await button.click();
  check(await page.evaluate(n=>readingReview.length===n+1,before),'Individual listen button not wired');
  check(await page.evaluate(()=>readingReview.at(-1).trim().length>3),'Individual listen text empty');
 }
 await page.locator('.additive-notes summary').click();await page.locator('.details-speak').click();
 check(await page.evaluate(()=>readingReview.at(-1).includes('nhóm một')&&readingReview.at(-1).includes('nhóm hai')),'Additive guide not explained in speech');
 await page.locator('.ingredient-source-details summary').click();
 for(const link of await page.locator('.ingredient-source-details a').all())check((await link.getAttribute('href')).startsWith('https://'),'Invalid source link');
 await page.locator('.nutrition-details summary').click();check((await page.locator('.nutrition-details').textContent()).includes('110 mg'),'Nutrition details units wrong');
 if(await page.locator('#reading-toggle').getAttribute('aria-pressed')!=='true')await page.locator('#reading-toggle').click();
 for(const width of [375,1280]){
  await page.setViewportSize({width,height:900});
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Large text overflow '+width);
 }
 await page.locator('.skip-link').focus();await page.keyboard.press('Enter');check(page.url().endsWith('#main'),'Skip link not working');
 for(const path of ['/vendor/THIRD_PARTY_NOTICES.md','/vendor/zxing/LICENSE','/vendor/tesseract/LICENSE.md'])check((await page.request.get('http://127.0.0.1:8080'+path)).ok(),'Broken local license '+path);
 await page.locator('.topbar .brand').click();check(!await page.locator('#result-section').isVisible(),'Home navigation broken');
 check(errors.length===0,errors.join('; '));
 return {passed:['summary/individual reading buttons','additive audio guide','source links','nutrition disclosure','large text 375/1280','skip link','local notices/licenses','home navigation'],errors};
}
