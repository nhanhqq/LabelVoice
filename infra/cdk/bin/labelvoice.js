#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const cdk = require('aws-cdk-lib');
const { AwsSolutionsChecks } = require('cdk-nag');
const { LabelVoiceTrialStack } = require('../lib/labelvoice-trial-stack');
const { LabelVoiceProductionStack } = require('../lib/labelvoice-production-stack');

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.LV_AWS_REGION || process.env.CDK_DEFAULT_REGION || 'ap-southeast-1';
const buildProduction = (process.env.LV_BUILD_PRODUCTION_STACK || '').trim().toLowerCase() === 'true';

if (!account) {
  throw new Error('Set AWS_PROFILE to an authenticated profile so CDK can resolve the target account.');
}
if (buildProduction) {
  const expectedAccount = (process.env.LABELVOICE_EXPECTED_AWS_ACCOUNT || '').trim();
  if (!/^\d{12}$/.test(expectedAccount)) {
    throw new Error('Set LABELVOICE_EXPECTED_AWS_ACCOUNT to the 12-digit account ID verified for production.');
  }
  const profile = (process.env.AWS_PROFILE || '').trim();
  if (!profile) {
    throw new Error('Set AWS_PROFILE to the production profile before synthesizing or deploying production.');
  }
  let credentialAccount;
  try {
    credentialAccount = execFileSync('aws', [
      'sts', 'get-caller-identity', '--profile', profile, '--query', 'Account', '--output', 'text',
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    throw new Error(`Could not verify AWS credentials for profile "${profile}" with sts get-caller-identity.`);
  }
  if (credentialAccount !== account) {
    throw new Error(`CDK account ${account} does not match profile "${profile}" account ${credentialAccount}.`);
  }
  if (account !== expectedAccount) {
    throw new Error(`Production account mismatch: credentials resolve to ${account}, expected ${expectedAccount}.`);
  }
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
if (buildProduction) {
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
