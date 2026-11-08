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
      description: 'LabelVoice production read-only website handler.',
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
      handler: 'labelvoice.aws_web_handler.handler',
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

    const routes = [
      { id: 'ProductionRootRoute', key: 'GET /' },
      { id: 'ProductionIndexRoute', key: 'GET /index.html' },
      { id: 'ProductionStylesRoute', key: 'GET /styles.css' },
      { id: 'ProductionScriptRoute', key: 'GET /app.js' },
      { id: 'ProductionHealthRoute', key: 'GET /v1/health' },
      { id: 'ProductionProductRoute', key: 'GET /v1/products/{gtin}' },
    ];
    for (const route of routes) {
      const apiRoute = new apigatewayv2.CfnRoute(this, route.id, {
        apiId: api.ref,
        routeKey: route.key,
        authorizationType: 'NONE',
        target: cdk.Fn.join('', ['integrations/', integration.ref]),
      });
      cdk.Validations.of(apiRoute).acknowledge({
        id: 'AwsSolutions-APIG4',
        reason: 'Anonymous access is intentional for a public read-only lookup site. No user accounts or writes exist; HTTP API throttling, Lambda reserved concurrency, persistent daily request quotas, and strict upstream caps bound the pilot.',
      });
    }

    new lambda.CfnPermission(this, 'ProductionApiInvokePermission', {
      action: 'lambda:InvokeFunction',
      functionName: handler.functionArn,
      principal: 'apigateway.amazonaws.com',
      sourceAccount: cdk.Aws.ACCOUNT_ID,
      sourceArn: cdk.Arn.format({
        service: 'execute-api',
        resource: api.ref,
        resourceName: '*/*/*',
      }, this),
    });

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
        throttlingBurstLimit: 5,
        throttlingRateLimit: 2,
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
