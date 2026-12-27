import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

export interface AuthStackProps extends StackProps {
  /** Deployment stage, for example `dev`, `staging` or `prod`. */
  stage: string;
}

/**
 * Cognito resources for Kyndex POS.
 *
 * Cognito handles **identity** only: passwords, sessions and tokens. Roles,
 * shop membership and permissions live in Postgres, keyed by the Cognito `sub`.
 *
 * Users are created only by the API (admins invite staff). Self sign-up is off.
 * Every user has an internal Cognito username (a UUID, equal to `users.id`) and
 * signs in with one of two aliases: their email address, or a `preferred_username`
 * (for cashiers without an email address).
 */
export class AuthStack extends Stack {
  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    const { stage } = props;
    const isProd = stage === 'prod';

    const userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `kyndex-pos-${stage}`,
      featurePlan: cognito.FeaturePlan.LITE,
      selfSignUpEnabled: false,
      // Sign-in aliases are fixed at creation and cannot be changed later.
      signInAliases: { username: true, email: true, preferredUsername: true },
      signInCaseSensitive: false,
      autoVerify: { email: true },
      // When a user changes email, keep the old one active until the new one is verified.
      keepOriginal: { email: true },
      standardAttributes: {
        email: { required: false, mutable: true },
        fullname: { required: false, mutable: true },
        preferredUsername: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 10,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
        tempPasswordValidity: Duration.days(7),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      mfa: cognito.Mfa.OFF,
      userInvitation: {
        emailSubject: 'Your Kyndex POS account',
        emailBody:
          'Hello,<br/><br/>An account has been created for you on Kyndex POS.<br/><br/>' +
          'Email: {username}<br/>Temporary password: <b>{####}</b><br/><br/>' +
          'You will be asked to choose a new password the first time you sign in. ' +
          'The temporary password expires in 7 days.',
      },
      userVerification: {
        emailSubject: 'Your Kyndex POS verification code',
        emailBody: 'Your Kyndex POS verification code is {####}',
      },
      deletionProtection: isProd,
      removalPolicy: isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });

    // Confidential client used only by the API. The secret never reaches a browser.
    const apiClient = userPool.addClient('ApiClient', {
      userPoolClientName: `kyndex-pos-${stage}-api`,
      generateSecret: true,
      authFlows: { userPassword: true },
      disableOAuth: true,
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
      accessTokenValidity: Duration.minutes(15),
      idTokenValidity: Duration.minutes(15),
      refreshTokenValidity: Duration.days(7),
    });

    // Attach to the API's runtime role (ECS task role, Lambda role) or the IAM user used locally.
    const apiPolicy = new iam.ManagedPolicy(this, 'ApiCognitoPolicy', {
      managedPolicyName: `kyndex-pos-${stage}-api-cognito`,
      description:
        'Lets the Kyndex POS API manage users in its Cognito user pool',
      statements: [
        new iam.PolicyStatement({
          actions: [
            'cognito-idp:AdminCreateUser',
            'cognito-idp:AdminDeleteUser',
            'cognito-idp:AdminDisableUser',
            'cognito-idp:AdminEnableUser',
            'cognito-idp:AdminGetUser',
            'cognito-idp:AdminResetUserPassword',
            'cognito-idp:AdminSetUserPassword',
            'cognito-idp:AdminUpdateUserAttributes',
            'cognito-idp:AdminUserGlobalSignOut',
          ],
          resources: [userPool.userPoolArn],
        }),
      ],
    });

    new CfnOutput(this, 'Region', { value: this.region });
    new CfnOutput(this, 'UserPoolId', { value: userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', {
      value: apiClient.userPoolClientId,
    });
    new CfnOutput(this, 'ApiCognitoPolicyArn', {
      value: apiPolicy.managedPolicyArn,
    });
  }
}
