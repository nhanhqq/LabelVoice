const { test } = require('node:test');
const assert = require('node:assert/strict');
const cdk = require('aws-cdk-lib');
const { Template } = require('aws-cdk-lib/assertions');
const { LabelVoiceProductionStack } = require('../lib/labelvoice-production-stack');
const { LabelVoiceTrialStack } = require('../lib/labelvoice-trial-stack');

function synth(secret = '') {
  Object.assign(process.env, {
    LABELVOICE_OFF_ENABLED: 'true', LABELVOICE_OFF_PRODUCTION_APPROVED: 'true',
    LABELVOICE_OFF_CONTACT_EMAIL: 'test@example.org',
    LABELVOICE_OFF_BASE_URL: 'https://world.openfoodfacts.org',
    LABELVOICE_GOOGLE_TTS_SECRET_ARN: secret,
  });
  const app = new cdk.App();
  return Template.fromStack(new LabelVoiceProductionStack(app, 'Review', {
    env: { account: '123456789012', region: 'ap-southeast-1' },
  })).toJSON().Resources;
}

test('three isolated production functions and correctly targeted API routes', () => {
  const resources = synth();
  const functions = Object.entries(resources).filter(([, r]) => r.Type === 'AWS::Lambda::Function');
  assert.equal(functions.length, 3);
  const byHandler = Object.fromEntries(functions.map(([id, r]) => [r.Properties.Handler, { id, ...r.Properties }]));
  const site = byHandler['labelvoice.aws_site_handler.handler'];
  const product = byHandler['labelvoice.aws_product_handler.handler'];
  const speech = byHandler['labelvoice.aws_speech_handler.handler'];
  assert.ok(site && product && speech);
  assert.equal(new Set(functions.map(([, r]) => JSON.stringify(r.Properties.Role))).size, 3);
  assert.equal(site.Environment.Variables.DATA_TABLE, undefined);
  assert.equal(speech.Environment.Variables.LABELVOICE_GOOGLE_TTS_ENABLED, 'false');
  assert.equal(speech.ReservedConcurrentExecutions, 1);
  assert.equal(speech.Timeout, 10);
  const routes = Object.values(resources).filter(r => r.Type === 'AWS::ApiGatewayV2::Route');
  assert.deepEqual(routes.map(r => r.Properties.RouteKey).sort(), [
    'GET /', 'GET /{proxy+}', 'GET /v1/health', 'GET /v1/products/{gtin}', 'POST /v1/speech',
  ].sort());
  for (const route of routes) {
    const integrationId = route.Properties.Target['Fn::Join'][1][1].Ref;
    const fnId = resources[integrationId].Properties.IntegrationUri['Fn::GetAtt'][0];
    const expected = route.Properties.RouteKey === 'POST /v1/speech' ? speech :
      route.Properties.RouteKey === 'GET /v1/products/{gtin}' ? product : site;
    assert.equal(fnId, expected.id, route.Properties.RouteKey);
  }
  const policies = Object.values(resources).filter(r => r.Type === 'AWS::IAM::Policy');
  const sitePolicy = policies.find(r => r.Properties.Roles.includes(site.Role['Fn::GetAtt'][0]) ||
    JSON.stringify(r.Properties.Roles).includes(site.Role['Fn::GetAtt'][0]));
  assert.ok(sitePolicy);
  assert.ok(!JSON.stringify(sitePolicy).includes('dynamodb:'));
  assert.ok(!JSON.stringify(sitePolicy).includes('secretsmanager:'));
  const speechPolicy = policies.find(r => JSON.stringify(r.Properties.Roles).includes(speech.Role['Fn::GetAtt'][0]));
  const dbStatements = speechPolicy.Properties.PolicyDocument.Statement.filter(r => JSON.stringify(r.Action).includes('dynamodb:'));
  assert.equal(dbStatements.length, 1);
  assert.equal(dbStatements[0].Action, 'dynamodb:UpdateItem');
  assert.deepEqual(dbStatements[0].Condition, {
    'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': ['quota#speech#*'] },
  });
  assert.equal(Object.values(resources).filter(r => r.Type === 'AWS::Logs::LogGroup').length, 4);
  assert.equal(Object.values(resources).filter(r => r.Type === 'AWS::Lambda::Permission').length, 3);
});

test('speech secret is server-only and scoped to its one ARN', () => {
  const arn = 'arn:aws:secretsmanager:ap-southeast-1:123456789012:secret:tts-test-AbCdEf';
  const resources = synth(arn);
  const speech = Object.values(resources).find(r => r.Properties?.Handler === 'labelvoice.aws_speech_handler.handler');
  assert.equal(speech.Properties.Environment.Variables.GOOGLE_TTS_SECRET_ARN, arn);
  assert.equal(speech.Properties.Environment.Variables.LABELVOICE_GOOGLE_TTS_ENABLED, 'true');
  const permissions = Object.values(resources).filter(r => r.Type === 'AWS::IAM::Policy')
    .flatMap(r => r.Properties.PolicyDocument.Statement)
    .filter(r => JSON.stringify(r.Action).includes('secretsmanager:'));
  assert.equal(permissions.length, 1);
  assert.equal(permissions[0].Resource, arn);
});

test('trial remains one synthetic function and allows all reader asset paths', () => {
  process.env.LV_LAMBDA_ASSET_BUCKET = 'labelvoice-unit-test-assets';
  process.env.LV_LAMBDA_ASSET_KEY = 'unit-test.zip';
  const app = new cdk.App();
  const resources = Template.fromStack(new LabelVoiceTrialStack(app, 'TrialReview', {
    env: { account: '123456789012', region: 'ap-southeast-1' },
  })).toJSON().Resources;
  const functions = Object.values(resources).filter(r=>r.Type === 'AWS::Lambda::Function');
  assert.equal(functions.length, 1);
  assert.equal(functions[0].Properties.Environment.Variables.LABELVOICE_OFF_ENABLED, 'false');
  const routes = Object.values(resources).filter(r=>r.Type === 'AWS::ApiGatewayV2::Route');
  assert.ok(routes.some(r=>r.Properties.RouteKey === 'GET /{proxy+}'));
  assert.ok(!routes.some(r=>r.Properties.RouteKey === 'POST /v1/speech'));
});
