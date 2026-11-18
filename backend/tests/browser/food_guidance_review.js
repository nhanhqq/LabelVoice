async page => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const code = '4006381333931';
  const riceCode = '8936096740709';
  const field = (value, evidence_state = 'PRESENT') => ({ value, evidence_state, source_refs: ['off:test'] });
  let sample;
  let milkRecipes = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/v1/health', route => route.fulfill({ json: { recipes_enabled: true } }));
  await page.route('**/v1/recipes/*', (route) => route.request().url().endsWith('/milk')
    ? route.fulfill({ json: { source: 'spoonacular', recipes: milkRecipes } })
    : route.fulfill({ status: 503, json: { code: 'RECIPES_UNAVAILABLE' } }));
  await page.route(`**/v1/products/${code}`, route => route.fulfill({ json: sample }));
  await page.route(`**/v1/products/${riceCode}`, route => route.fulfill({ json: {
    gtin: riceCode, data_mode: 'reviewed_source', fields: { name: field('Gạo ST25 Bảo Minh'), quantity: field('3 kg') },
  } }));
  await page.goto('http://127.0.0.1:8080/');

  const find = async (name, fields, mealProduct) => {
    sample = { gtin: code, data_mode: 'open_food_facts', fields: { name: field(name), ...fields }, meal_product: mealProduct };
    await page.locator('#gtin-input').fill(code);
    await page.locator('#lookup-form').evaluate(form => form.requestSubmit());
    await page.getByText(name, { exact: true }).waitFor();
  };
  const alert = page.locator('.allergy-guidance');
  const tip = page.locator('.nutrition-guidance');
  const serving = page.locator('.serving-suggestion');
  const rice = {
    gtin: riceCode, name: 'Gạo ST25 Bảo Minh', quantity: '3 kg', use: 'Nấu cơm ăn cùng cá hộp và rau.',
    url: 'https://www.lottemart.vn/vi-bdg/product/gao-st25-bao-minh-thom-thuong-hang-tui-3kg-8936096740709-p231542', retailer: 'LOTTE Mart',
  };
  const herringRequest = page.waitForResponse('**/v1/recipes/herring');
  await find('Mẫu cá hộp', {
    ingredients_text: field('Cá trích 72%, dầu đậu nành 24%, nước, muối.'),
    food_group: field('canned_fish'),
  }, rice);
  check((await herringRequest).status() === 503, 'Recipe service error must retain reviewed suggestion');
  const fishWarning = await alert.innerText();
  check(fishWarning.includes('có cá') && fishWarning.includes('Có dầu đậu nành'), 'Missing fish or oil warning');
  check(!fishWarning.includes('có cá, đậu nành'), 'Soybean oil treated as a confirmed soy ingredient allergy');
  check((await tip.innerText()).includes('natri'), 'Missing canned fish advice');
  check((await serving.locator('.evidence-source a').getAttribute('href')).startsWith('https://www.uclh.nhs.uk/'), 'Missing category recipe source');
  const labelLink = serving.getByRole('button', { name: 'Xem thông tin nhãn' });
  check((await labelLink.boundingBox()).height >= 44, 'Label link is too short for touch');
  check((await serving.getByRole('link', { name: 'Xem tại LOTTE Mart' }).getAttribute('href')) === rice.url, 'Missing verified retailer');
  await labelLink.click();
  await page.getByText('Gạo ST25 Bảo Minh', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Về sản phẩm trước' }).click();
  await page.getByText('Mẫu cá hộp', { exact: true }).waitFor();

  await find('Mẫu sữa tươi', { food_group: field('milk'), ingredients_text: field('Sữa bò tươi.') });
  check((await alert.innerText()).includes('có sữa'), 'Missing dairy warning');
  check((await serving.innerText()).includes('cháo yến mạch'), 'Missing milk pairing');
  milkRecipes = [
    { title: 'Banana and Milk Porridge', url: 'https://spoonacular.com/recipes/recipe-123' },
    { title: 'Invalid external link', url: 'https://example.org/recipes/recipe-321' },
  ];
  await find('Mẫu sữa có công thức', { food_group: field('milk'), ingredients_text: field('Sữa bò tươi.') });
  const recipe = serving.getByRole('link', { name: 'Banana and Milk Porridge' });
  await recipe.waitFor();
  check((await recipe.getAttribute('lang')) === 'en', 'Recipe language missing');
  check(await serving.getByText('Invalid external link').count() === 0, 'Unexpected external recipe accepted');
  check(await serving.locator('.evidence-source').count() === 0, 'Fallback remained after valid API results');

  await find('Mẫu đậu đóng hộp', { food_group: field('canned_legumes') });
  check((await serving.innerText()).includes('cơm và rau'), 'Missing bean pairing');

  await find('Mẫu cảnh báo vết trứng', { may_contain_allergens: field('May contain eggs', 'MAY_CONTAIN') });
  const traceWarning = await alert.innerText();
  check(traceWarning.includes('có thể chứa: eggs') && !traceWarning.includes('được nguồn ghi có'), 'Trace promoted to confirmed');
  check(await serving.count() === 0, 'Meal suggestion invented for an unknown category');

  await find('Mẫu sữa đậu nành', { ingredients_text: field('Nước, sữa đậu nành, đường.') });
  check((await alert.innerText()).includes('có đậu nành'), 'Soy ingredient missed');
  check(!(await alert.innerText()).includes('có sữa'), 'Soy milk misclassified as dairy');

  await find('Mẫu không ghi dị nguyên', { ingredients_text: field('Nước, không chứa cá, sữa hoặc trứng.') });
  check(await alert.count() === 0, 'Negative ingredient phrase treated as presence');

  await find('Mẫu nguồn xung đột', { allergens: field(null, 'CONFLICT') });
  check((await alert.innerText()).includes('nguồn ghi khác nhau'), 'Allergen conflict hidden');
  check(!(await alert.innerText()).includes('được nguồn ghi có'), 'Conflict announced as confirmed');

  await find('Mẫu không có dữ liệu', {});
  check(await alert.count() === 0 && await tip.count() === 0 && await serving.count() === 0, 'Missing data produced claims');
  check(await page.locator('.safety-reminder').isVisible(), 'Label-check reminder missing');
  check(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'Mobile layout overflows');
  return { passed: ['fish and soybean oil', 'recipe failure fallback', 'milk pairing', 'bean pairing', 'Spoonacular recipes', 'reject invalid link', 'verified retailer link', 'paired label and back', 'trace only', 'soy milk', 'negation', 'conflict', 'missing data', '390 px layout'] };
}
