# AWS Singapore cost scenario

This is a public-rate scenario for the plan's 100,000 API requests per month over 90 days. It is not an account quote, deployment, spend cap, or measured workload. Prices were read from AWS's public bulk price files for `ap-southeast-1` on 2026-11-08. The input file applies no free-tier allowance or account credits; for DynamoDB storage it uses the published marginal rate even though the price list also has a free storage tier. This errs high for that meter.

## Workload assumptions

- HTTP API: 100,000 requests per month, no additional billable data transfer modeled.
- Lambda: ARM64, 128 MiB for 250 ms per request, no provisioned concurrency. Runtime and memory are scenario values, not measurements.
- DynamoDB: one eventually consistent read of an item no larger than 4 KiB for every API request (0.5 read request unit each); at most one 1 KiB write for each of the plan's 500 daily upstream-miss cap; 250 MB stored throughout all three months.
- CloudWatch Logs: 1 KiB ingested per API request, seven-day retention, and steady 100,000 requests per month.
- Requests and storage are held at the same modeled rate for all three months. The plan's 500/day OFF quota does not itself guarantee 500 DynamoDB writes; that is a conservative scenario for that write meter.

Run `make estimate` for the calculated values. The model currently prices API Gateway HTTP API, Lambda request and duration, DynamoDB on-demand reads/writes/storage, and CloudWatch log ingestion/storage. It excludes Cognito, SSM, SNS, CloudWatch alarms/metrics/dashboards, CloudFormation/CDK artifacts, data transfer, taxes, indexes/transactions, and any services not listed in the CSV. Those need measured quantities or an account-specific AWS Pricing Calculator estimate before deployment. No modeled line implies the resources exist.

## AWS sources

- [AWS Price List bulk API guide](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/using-aws-price-list-bulk-api.html)
- [API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/)
- [Lambda pricing](https://aws.amazon.com/lambda/pricing/)
- [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/)
- [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)
- Regional published inputs: [API Gateway](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonApiGateway/current/ap-southeast-1/index.json), [Lambda](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/ap-southeast-1/index.json), [DynamoDB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonDynamoDB/current/ap-southeast-1/index.json), [CloudWatch](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudWatch/current/ap-southeast-1/index.json).

## Accessible reader architecture update

The current CDK defines three production Lambda functions (256 MiB each), separate concurrency limits 8/2/1 and optional Secrets Manager/Google TTS. The earlier single-handler scenario above is not a measured estimate for this upgrade. Static OCR asset downloads, optional secret reads and Google speech billing must be added using observed workloads and current provider prices before a deployment cost review.
