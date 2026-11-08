#!/usr/bin/env node
const cdk = require('aws-cdk-lib');
const { AwsSolutionsChecks } = require('cdk-nag');
const { LabelVoiceTrialStack } = require('../lib/labelvoice-trial-stack');

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.LV_AWS_REGION || process.env.CDK_DEFAULT_REGION || 'ap-southeast-1';

if (!account) {
  throw new Error('Set AWS_PROFILE to an authenticated profile so CDK can resolve the target account.');
}

const app = new cdk.App();
const stack = new LabelVoiceTrialStack(app, 'LabelVoiceTrial', {
  env: { account, region },
  description: 'Temporary HTTPS LabelVoice website/API smoke test; public synthetic fixture only.',
  terminationProtection: false,
  synthesizer: new cdk.DefaultStackSynthesizer({ generateBootstrapVersionRule: false }),
});

cdk.Tags.of(stack).add('Project', 'LabelVoice');
cdk.Tags.of(stack).add('Lifecycle', 'TemporaryTrial');
cdk.Tags.of(stack).add('DataClass', 'Synthetic');

cdk.Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
