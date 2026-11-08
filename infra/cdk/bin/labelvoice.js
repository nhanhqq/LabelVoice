#!/usr/bin/env node
const cdk = require('aws-cdk-lib');
const { AwsSolutionsChecks } = require('cdk-nag');
const { LabelVoiceTrialStack } = require('../lib/labelvoice-trial-stack');
const { LabelVoiceProductionStack } = require('../lib/labelvoice-production-stack');

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.LV_AWS_REGION || process.env.CDK_DEFAULT_REGION || 'ap-southeast-1';

if (!account) {
  throw new Error('Set AWS_PROFILE to an authenticated profile so CDK can resolve the target account.');
}

const app = new cdk.App();
let stack;
if ((process.env.LV_BUILD_TRIAL_STACK || 'true').trim().toLowerCase() !== 'false') {
  stack = new LabelVoiceTrialStack(app, 'LabelVoiceTrial', {
    env: { account, region },
    description: 'Temporary HTTPS LabelVoice website/API smoke test; public synthetic fixture only.',
    terminationProtection: false,
    synthesizer: new cdk.DefaultStackSynthesizer({ generateBootstrapVersionRule: false }),
  });
}

let productionStack;
if ((process.env.LV_BUILD_PRODUCTION_STACK || '').trim().toLowerCase() === 'true') {
  productionStack = new LabelVoiceProductionStack(app, 'LabelVoiceProduction', {
    env: { account, region },
    description: 'LabelVoice public read-only website and bounded Open Food Facts lookup.',
    terminationProtection: true,
  });
}

if (stack) {
  cdk.Tags.of(stack).add('Project', 'LabelVoice');
  cdk.Tags.of(stack).add('Lifecycle', 'TemporaryTrial');
  cdk.Tags.of(stack).add('DataClass', 'Synthetic');
}
if (productionStack) {
  cdk.Tags.of(productionStack).add('Project', 'LabelVoice');
  cdk.Tags.of(productionStack).add('Lifecycle', 'Production');
  cdk.Tags.of(productionStack).add('DataClass', 'ExternalProductCache');
}

cdk.Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
