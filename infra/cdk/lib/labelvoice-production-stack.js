const path = require('node:path');
const cdk = require('aws-cdk-lib');
const apigatewayv2 = require('aws-cdk-lib/aws-apigatewayv2');
const dynamodb = require('aws-cdk-lib/aws-dynamodb');
const iam = require('aws-cdk-lib/aws-iam');
const lambda = require('aws-cdk-lib/aws-lambda');
const logs = require('aws-cdk-lib/aws-logs');

const OFF_EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

class LabelVoiceProductionStack extends cdk.Stack {
  constructor(scope, id, props) {
    super(scope, id, props);

    const contactEmail = (process.env.LABELVOICE_OFF_CONTACT_EMAIL || '').trim();
    const offEnabled = (process.env.LABELVOICE_OFF_ENABLED || '').trim().toLowerCase() === 'true';
    const offApproved = (process.env.LABELVOICE_OFF_PRODUCTION_APPROVED || '').trim().toLowerCase() === 'true';
    const baseUrl = (process.env.LABELVOICE_OFF_BASE_URL || 'https://world.openfoodfacts.org').replace(/\/$/, '');
    if (!offEnabled || !offApproved || !OFF_EMAIL.test(contactEmail) || baseUrl !== 'https://world.openfoodfacts.org') {
      throw new Error(
        'Production synth/deploy requires LABELVOICE_OFF_ENABLED=true, a real LABELVOICE_OFF_CONTACT_EMAIL, ' +
        'LABELVOICE_OFF_BASE_URL=https://world.openfoodfacts.org, and LABELVOICE_OFF_PRODUCTION_APPROVED=true ' +
        'after provider usage and license review.'
      );
    }

    const dailyLookupLimit = process.env.LABELVOICE_DAILY_LOOKUP_LIMIT || '100';
    if (!/^\d+$/.test(dailyLookupLimit) || Number(dailyLookupLimit) < 1 || Number(dailyLookupLimit) > 10000) {
      throw new Error('LABELVOICE_DAILY_LOOKUP_LIMIT must be an integer from 1 to 10000.');
    }

    const table = new dynamodb.Table(this, 'ProductionCache', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      timeToLiveAttribute: 'expiresAt',
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const functionName = 'LabelVoiceProductionHandler';
    const functionLogs = new logs.LogGroup(this, 'ProductionHandlerLogs', {
      logGroupName: `/aws/lambda/${functionName}`,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const handlerRole = new iam.Role(this, 'ProductionHandlerRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'LabelVoice product lookup, cache and quota handler.',
    });
    handlerRole.addToPolicy(new iam.PolicyStatement({
      actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
      resources: [`${functionLogs.logGroupArn}:*`],
    }));
    cdk.Validations.of(handlerRole).acknowledge({
      id: 'AwsSolutions-IAM5[Resource::<ProductionHandlerLogs09497CA6.Arn>:*]',
      reason: 'CloudWatch log stream names are created dynamically; writes are restricted to the LabelVoice production Lambda log group.',
    });

    const handler = new lambda.Function(this, 'ProductionHandler', {
      functionName,
      runtime: lambda.Runtime.PYTHON_3_14,
      architecture: lambda.Architecture.ARM_64,
      handler: 'labelvoice.aws_product_handler.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../../../backend/src'), {
        exclude: ['**/__pycache__/**', '**/*.pyc'],
      }),
      memorySize: 256,
      timeout: cdk.Duration.seconds(5),
      reservedConcurrentExecutions: 2,
      logGroup: functionLogs,
      role: handlerRole,
      environment: {
        DATA_TABLE: table.tableName,
        APP_MODE: 'aws-production',
        DAILY_LOOKUP_LIMIT: dailyLookupLimit,
        LABELVOICE_OFF_ENABLED: 'true',
        LABELVOICE_OFF_CONTACT_EMAIL: contactEmail,
        LABELVOICE_OFF_BASE_URL: baseUrl,
        OFF_MAX_PER_MINUTE: '10',
        OFF_MAX_PER_DAY: '25',
        OFF_CACHE_TTL_SECONDS: '604800',
        OFF_NEGATIVE_TTL_SECONDS: '21600',
        OFF_LOCK_LEASE_SECONDS: '8',
      },
    });

    table.grant(handlerRole, 'dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem');

    // Independent functions keep static downloads and speech failures away from lookups.
    const makeHandler = (id, name, entry, timeout, concurrency, environment) => {
      const logGroup = new logs.LogGroup(this, `${id}Logs`, {
        logGroupName: `/aws/lambda/${name}`,
        retention: logs.RetentionDays.TWO_WEEKS,
        removalPolicy: cdk.RemovalPolicy.RETAIN,
      });
      const role = new iam.Role(this, `${id}Role`, {
        assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      });
      role.addToPolicy(new iam.PolicyStatement({
        actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [`${logGroup.logGroupArn}:*`],
      }));
      cdk.Validations.of(role).acknowledge({
        id: `AwsSolutions-IAM5[Resource::<${this.getLogicalId(logGroup.node.defaultChild)}.Arn>:*]`,
        reason: 'Dynamic log stream writes are scoped to this function log group only.',
      });
      return new lambda.Function(this, id, {
        functionName: name, runtime: lambda.Runtime.PYTHON_3_14,
        architecture: lambda.Architecture.ARM_64,
        handler: entry, code: lambda.Code.fromAsset(path.join(__dirname, '../../../backend/src'), {
          exclude: ['**/__pycache__/**', '**/*.pyc'],
        }),
        memorySize: 256, timeout: cdk.Duration.seconds(timeout),
        reservedConcurrentExecutions: concurrency, logGroup, role, environment,
      });
    };
    const speechSecretArn = (process.env.LABELVOICE_GOOGLE_TTS_SECRET_ARN || '').trim();
    if (speechSecretArn && !/^arn:aws:secretsmanager:[a-z0-9-]+:\d{12}:secret:[A-Za-z0-9/_+=.@-]+$/.test(speechSecretArn)) {
      throw new Error('LABELVOICE_GOOGLE_TTS_SECRET_ARN must be a complete Secrets Manager ARN.');
    }
    const site = makeHandler('SiteHandler', 'LabelVoiceSiteHandler',
      'labelvoice.aws_site_handler.handler', 5, 8, {
        APP_MODE: 'aws-production',
        LABELVOICE_GOOGLE_TTS_ENABLED: speechSecretArn ? 'true' : 'false',
      });
    const speech = makeHandler('SpeechHandler', 'LabelVoiceSpeechHandler',
      'labelvoice.aws_speech_handler.handler', 10, 1, {
        DATA_TABLE: table.tableName,
        LABELVOICE_GOOGLE_TTS_ENABLED: speechSecretArn ? 'true' : 'false',
        GOOGLE_TTS_SECRET_ARN: speechSecretArn,
      });
    speech.addToRolePolicy(new iam.PolicyStatement({
      actions: ['dynamodb:UpdateItem'], resources: [table.tableArn],
      conditions: { 'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': ['quota#speech#*'] } },
    }));
    if (speechSecretArn) {
      speech.addToRolePolicy(new iam.PolicyStatement({
        actions: ['secretsmanager:GetSecretValue'], resources: [speechSecretArn],
      }));
    }

    const apiLogs = new logs.LogGroup(this, 'ProductionApiLogs', {
      logGroupName: '/aws/apigateway/LabelVoiceProduction',
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const api = new apigatewayv2.CfnApi(this, 'ProductionHttpApi', {
      name: 'LabelVoiceProduction',
      protocolType: 'HTTP',
      description: 'Public Vietnamese food-label website with bounded product lookups.',
    });
    const integration = new apigatewayv2.CfnIntegration(this, 'ProductionIntegration', {
      apiId: api.ref,
      integrationType: 'AWS_PROXY',
      integrationMethod: 'POST',
      integrationUri: handler.functionArn,
      payloadFormatVersion: '2.0',
      timeoutInMillis: 5000,
    });

    const targets = [
      { id: 'Product', fn: handler, integration, routes: ['GET /v1/products/{gtin}'] },
      { id: 'Site', fn: site, routes: ['GET /', 'GET /{proxy+}', 'GET /v1/health'] },
      { id: 'Speech', fn: speech, routes: ['POST /v1/speech'] },
    ];
    for (const target of targets) {
      const targetIntegration = target.integration || new apigatewayv2.CfnIntegration(this, `${target.id}Integration`, {
        apiId: api.ref, integrationType: 'AWS_PROXY', integrationMethod: 'POST',
        integrationUri: target.fn.functionArn, payloadFormatVersion: '2.0',
        timeoutInMillis: target.id === 'Speech' ? 10000 : 5000,
      });
      target.routes.forEach((key, index) => {
        const apiRoute = new apigatewayv2.CfnRoute(this, `${target.id}Route${index}`, {
          apiId: api.ref, routeKey: key, authorizationType: 'NONE',
          target: cdk.Fn.join('', ['integrations/', targetIntegration.ref]),
        });
        cdk.Validations.of(apiRoute).acknowledge({
          id: 'AwsSolutions-APIG4',
          reason: 'Public label reader; no account required. Strict handler route allowlists, HTTP throttling, separate concurrency and persistent lookup/speech quotas bound anonymous requests.',
        });
      });
      new lambda.CfnPermission(this, `${target.id}ApiInvokePermission`, {
        action: 'lambda:InvokeFunction', functionName: target.fn.functionArn,
        principal: 'apigateway.amazonaws.com', sourceAccount: cdk.Aws.ACCOUNT_ID,
        sourceArn: cdk.Arn.format({ service: 'execute-api', resource: api.ref,
          resourceName: '*/*/*' }, this),
      });
    }

    new apigatewayv2.CfnStage(this, 'ProductionDefaultStage', {
      apiId: api.ref,
      stageName: '$default',
      autoDeploy: true,
      accessLogSettings: {
        destinationArn: apiLogs.logGroupArn,
        format: JSON.stringify({
          requestId: '$context.requestId',
          routeKey: '$context.routeKey',
          status: '$context.status',
          responseLength: '$context.responseLength',
        }),
      },
      defaultRouteSettings: {
        throttlingBurstLimit: 20,
        throttlingRateLimit: 10,
      },
    });

    new cdk.CfnOutput(this, 'ProductionWebsiteUrl', { value: api.attrApiEndpoint });
    new cdk.CfnOutput(this, 'ProductionCacheTableName', { value: table.tableName });
    new cdk.CfnOutput(this, 'ProductionDailyLookupLimit', { value: dailyLookupLimit });

    cdk.Validations.of(table).acknowledge({
      id: 'AwsSolutions-DDB3',
      reason: 'The table stores only rebuildable Open Food Facts cache entries and expiring quota/lock counters; no curated records or user data are stored, so continuous backups would add cost without protecting a source of truth.',
    });
  }
}

module.exports = { LabelVoiceProductionStack };
