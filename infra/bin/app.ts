import { App, Tags } from 'aws-cdk-lib';
import { AuthStack } from '../lib/auth-stack';

const app = new App();

const stage: string = app.node.tryGetContext('stage') ?? 'dev';
if (!/^[a-z][a-z0-9-]{1,15}$/.test(stage)) {
  throw new Error(
    `Invalid stage "${stage}". Use lowercase letters, digits and dashes.`,
  );
}

new AuthStack(app, `KyndexPos-${stage}-Auth`, {
  stage,
  // Account and region come from the AWS profile (`--profile`) used to run the CDK.
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
  description: `Kyndex POS (${stage}): Cognito user pool and API access policy`,
});

Tags.of(app).add('project', 'kyndex-pos');
Tags.of(app).add('stage', stage);
