const cdk = require('aws-cdk-lib');
const apigatewayv2 = require('aws-cdk-lib/aws-apigatewayv2');
const dynamodb = require('aws-cdk-lib/aws-dynamodb');
const iam = require('aws-cdk-lib/aws-iam');
const lambda = require('aws-cdk-lib/aws-lambda');
const logs = require('aws-cdk-lib/aws-logs');
const s3 = require('aws-cdk-lib/aws-s3');

class LabelVoiceTrialStack extends cdk.Stack {
  constructor(scope, id, props) {
    super(scope, id, props);

    const table = new dynamodb.Table(this, 'TrialData', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const functionName = 'LabelVoiceTrialHandler';
    const functionLogs = new logs.LogGroup(this, 'HandlerLogs', {
      logGroupName: `/aws/lambda/${functionName}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const handlerRole = new iam.Role(this, 'HandlerExecutionRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'LabelVoice temporary trial handler role.',
    });
    handlerRole.addToPolicy(new iam.PolicyStatement({
      actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
      resources: [`${functionLogs.logGroupArn}:*`],
    }));
    cdk.Validations.of(handlerRole).acknowledge({
      id: 'AwsSolutions-IAM5[Resource::<HandlerLogs6FD01908.Arn>:*]',
      reason: 'CloudWatch creates stream names dynamically; writes are restricted to this Lambda function log group.',
    });

    const assetBucketName = process.env.LV_LAMBDA_ASSET_BUCKET;
    const assetKey = process.env.LV_LAMBDA_ASSET_KEY;
    if (!assetBucketName || !assetKey) {
      throw new Error('Set LV_LAMBDA_ASSET_BUCKET and LV_LAMBDA_ASSET_KEY using the temporary deployment asset bucket.');
    }
    const assetBucket = s3.Bucket.fromBucketName(this, 'TemporaryCodeBucket', assetBucketName);
    const handler = new lambda.Function(this, 'LookupHandler', {
      functionName,
      runtime: lambda.Runtime.PYTHON_3_14,
      architecture: lambda.Architecture.ARM_64,
      handler: 'labelvoice.aws_web_handler.handler',
      code: lambda.Code.fromBucket(assetBucket, assetKey),
      memorySize: 128,
      timeout: cdk.Duration.seconds(3),
      logGroup: functionLogs,
      role: handlerRole,
      environment: {
        DATA_TABLE: table.tableName,
        APP_MODE: 'aws-synthetic-trial',
        DAILY_LOOKUP_LIMIT: '100',
        LABELVOICE_OFF_ENABLED: 'false',
        LABELVOICE_OFF_CONTACT_EMAIL: '',
        LABELVOICE_OFF_BASE_URL: 'https://world.openfoodfacts.net',
        OFF_MAX_PER_MINUTE: '10',
        OFF_MAX_PER_DAY: '25',
        OFF_CACHE_TTL_SECONDS: '604800',
        OFF_NEGATIVE_TTL_SECONDS: '21600',
      },
    });
    cdk.Validations.of(assetBucket).acknowledge({
      id: 'Annotation::@aws-cdk/aws-lambda:codeFromBucketObjectVersionNotSpecified',
      reason: 'Each smoke run creates a unique private bucket and immutable object key, then deletes both after CloudFormation has copied the ZIP.',
    });

    table.grant(handlerRole, 'dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem');

    const apiLogs = new logs.LogGroup(this, 'ApiAccessLogs', {
      logGroupName: '/aws/apigateway/LabelVoiceTrial',
      retention: logs.RetentionDays.THREE_DAYS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const api = new apigatewayv2.CfnApi(this, 'HttpApi', {
      name: 'LabelVoiceTrial',
      protocolType: 'HTTP',
      description: 'Temporary HTTPS website and read-only API over synthetic test data.',
    });

    const integration = new apigatewayv2.CfnIntegration(this, 'LambdaIntegration', {
      apiId: api.ref,
      integrationType: 'AWS_PROXY',
      integrationMethod: 'POST',
      integrationUri: handler.functionArn,
      payloadFormatVersion: '2.0',
      timeoutInMillis: 3000,
    });

    const routes = [
      { id: 'WebRootRoute', key: 'GET /' },
      { id: 'WebAssetProxyRoute', key: 'GET /{proxy+}' },
      { id: 'WebIndexRoute', key: 'GET /index.html' },
      { id: 'WebStylesRoute', key: 'GET /styles.css' },
      { id: 'WebScriptRoute', key: 'GET /app.js' },
      { id: 'HealthRoute', key: 'GET /v1/health' },
      { id: 'ProductRoute', key: 'GET /v1/products/{gtin}' },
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
        reason: 'Temporary read-only smoke site serves only synthetic fixtures; there are no account writes or user records, API throttling is low, and valid product lookups have an atomic daily cap. This public access is removed by stack deletion.',
      });
    }

    new lambda.CfnPermission(this, 'HttpApiInvokePermission', {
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

    new apigatewayv2.CfnStage(this, 'DefaultStage', {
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

    new cdk.CfnOutput(this, 'ApiUrl', { value: api.attrApiEndpoint });
    new cdk.CfnOutput(this, 'DataTableName', { value: table.tableName });
    new cdk.CfnOutput(this, 'TrialDailyLookupLimit', { value: '100' });

    cdk.Validations.of(table).acknowledge({
      id: 'AwsSolutions-DDB3',
      reason: 'Temporary trial contains only synthetic data and is deleted immediately after website/API smoke verification; PITR is reserved for retained production data.',
    });
  }
}

module.exports = { LabelVoiceTrialStack };
