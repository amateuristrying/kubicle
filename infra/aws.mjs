import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const {
  AWS_PROFILE: profile,
  CUBIKAL_ACCOUNT: account,
  CUBIKAL_ENV: stage,
  SES_DOMAIN: domain,
  DOCUMENT_BUCKET: docs,
  BACKUP_BUCKET: backup,
} = process.env
const region = 'ap-south-1'
const task = process.argv[2]
const apply = process.argv.includes('--apply')
assert.match(account ?? '', /^\d{12}$/)
assert.match(stage ?? '', /^(staging|production)$/)
assert(profile && profile !== 'default', 'Select a named AWS profile')
function aws(service, operation, body, where = region) {
  const args = [
    service,
    operation,
    '--region',
    where,
    '--profile',
    profile,
    '--output',
    'json',
    '--no-cli-pager',
    '--cli-input-json',
    JSON.stringify(body),
  ]
  if (!apply) {
    console.info(args.join(' '))
    return {}
  }
  const output = execFileSync('aws', args, { encoding: 'utf8' })
  return output ? JSON.parse(output) : {}
}
if (apply) assert.equal(aws('sts', 'get-caller-identity', {}).Account, account)
function statement(Action, Resource) {
  return { Effect: 'Allow', Action, Resource }
}
if (task === 'budget') {
  const { BUDGET_USD: amount, BUDGET_EMAIL: email } = process.env
  assert.match(email ?? '', /^[^@\s]+@[^@\s]+\.[^@\s]+$/)
  assert(Number(amount) > 0)
  const BudgetName = 'Cubikal-' + stage
  aws(
    'budgets',
    'create-budget',
    {
      AccountId: account,
      Budget: {
        BudgetName,
        BudgetLimit: { Amount: amount, Unit: 'USD' },
        TimeUnit: 'MONTHLY',
        BudgetType: 'COST',
      },
      NotificationsWithSubscribers: [80, 100].map((Threshold) => ({
        Notification: {
          NotificationType: 'ACTUAL',
          ComparisonOperator: 'GREATER_THAN',
          Threshold,
          ThresholdType: 'PERCENTAGE',
        },
        Subscribers: [{ SubscriptionType: 'EMAIL', Address: email }],
      })),
    },
    'us-east-1',
  )
  if (apply)
    assert.equal(
      aws(
        'budgets',
        'describe-budget',
        { AccountId: account, BudgetName },
        'us-east-1',
      ).Budget.BudgetName,
      BudgetName,
    )
} else if (task === 'instance') {
  const {
    SSH_CIDR: cidr,
    KEY_PAIR: key,
    BLUEPRINT_ID: blueprint,
    BUNDLE_ID: bundle,
    AVAILABILITY_ZONE: zone,
  } = process.env
  assert.match(cidr ?? '', /^([0-9]{1,3}\.){3}[0-9]{1,3}\/32$/)
  assert.match(zone ?? '', /^ap-south-1[a-z]$/)
  assert(
    blueprint && bundle && key && stage === 'staging',
    'Staging only. Select a real image, key and bundle',
  )
  const name = 'cubikal-' + stage
  const tags = [
    { key: 'Project', value: 'Cubikal' },
    { key: 'Stage', value: stage },
  ]
  const bundles = aws('lightsail', 'get-bundles', {})
  if (apply)
    assert(
      bundles.bundles.some(
        (b) =>
          b.bundleId === bundle &&
          b.isActive &&
          b.ramSizeInGb >= 2 &&
          b.supportedPlatforms.includes('LINUX_UNIX'),
      ),
    )
  aws('lightsail', 'create-instances', {
    instanceNames: [name],
    availabilityZone: zone,
    blueprintId: blueprint,
    bundleId: bundle,
    keyPairName: key,
    ipAddressType: 'dualstack',
    tags,
  })
  if (apply) {
    for (let n = 0; n < 60; n++) {
      await new Promise((r) => setTimeout(r, 5000))
      if (
        aws('lightsail', 'get-instance-state', { instanceName: name }).state
          .name === 'running'
      )
        break
      assert(n !== 59, 'Instance did not start in time')
    }
  }
  aws('lightsail', 'put-instance-public-ports', {
    instanceName: name,
    portInfos: [
      { fromPort: 22, toPort: 22, protocol: 'tcp', cidrs: [cidr] },
      { fromPort: 443, toPort: 443, protocol: 'tcp', cidrs: ['0.0.0.0/0'] },
    ],
  })
  aws('lightsail', 'allocate-static-ip', { staticIpName: name })
  aws('lightsail', 'attach-static-ip', {
    staticIpName: name,
    instanceName: name,
  })
  if (apply)
    console.info(
      aws('lightsail', 'get-static-ip', { staticIpName: name }).staticIp
        .ipAddress,
    )
} else {
  assert.match(domain ?? '', /^[a-z0-9.-]+\.[a-z]{2,}$/)
  assert(docs !== backup)
  for (const name of [docs, backup])
    assert.match(name ?? '', /^cubikal-[a-z0-9-]{3,54}$/)
  if (task === 'policy') {
    const arn = (b) => 'arn:aws:s3:::' + b
    const common = ['s3:GetObject', 's3:PutObject', 's3:AbortMultipartUpload']
    const policy = (Statement) => ({ Version: '2012-10-17', Statement })
    console.info(
      JSON.stringify(
        {
          web: policy([
            statement(['s3:ListBucket'], arn(docs)),
            statement(
              [...common, 's3:DeleteObject'],
              [arn(docs) + '/users/*', arn(docs) + '/exports/*'],
            ),
            statement(['s3:PutObject'], arn(docs) + '/erased/*'),
            statement(
              ['ses:SendEmail'],
              'arn:aws:ses:' + region + ':' + account + ':identity/' + domain,
            ),
          ]),
          backup: policy([
            statement(common, arn(backup) + '/daily/*'),
            statement(['s3:ListBucket'], arn(backup)),
          ]),
        },
        null,
        2,
      ),
    )
  } else if (task === 'storage') {
    for (const Bucket of [docs, backup]) {
      const offsite = Bucket === backup
      const args = { Bucket, ExpectedBucketOwner: account }
      aws('s3api', 'create-bucket', {
        Bucket,
        CreateBucketConfiguration: { LocationConstraint: region },
        ObjectOwnership: 'BucketOwnerEnforced',
      })
      aws('s3api', 'put-public-access-block', {
        ...args,
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          IgnorePublicAcls: true,
          BlockPublicPolicy: true,
          RestrictPublicBuckets: true,
        },
      })
      aws('s3api', 'put-bucket-encryption', {
        ...args,
        ServerSideEncryptionConfiguration: {
          Rules: [
            { ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } },
          ],
        },
      })
      aws('s3api', 'put-bucket-policy', {
        ...args,
        Policy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Deny',
              Principal: '*',
              Action: 's3:*',
              Resource: [
                'arn:aws:s3:::' + Bucket,
                'arn:aws:s3:::' + Bucket + '/*',
              ],
              Condition: { Bool: { 'aws:SecureTransport': 'false' } },
            },
          ],
        }),
      })
      aws('s3api', 'put-bucket-lifecycle-configuration', {
        ...args,
        LifecycleConfiguration: {
          Rules: [
            {
              ID: 'temporary',
              Filter: { Prefix: offsite ? 'daily/' : 'exports/' },
              Status: 'Enabled',
              Expiration: { Days: offsite ? 30 : 1 },
            },
            ...(!offsite
              ? [
                  {
                    ID: 'restore-markers',
                    Filter: { Prefix: 'erased/' },
                    Status: 'Enabled',
                    Expiration: { Days: 35 },
                  },
                ]
              : []),
            {
              ID: 'incomplete',
              Filter: { Prefix: '' },
              Status: 'Enabled',
              AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
            },
          ],
        },
      })
      if (apply)
        assert(
          Object.values(
            aws('s3api', 'get-public-access-block', args)
              .PublicAccessBlockConfiguration,
          ).every(Boolean),
        )
    }
  } else if (task === 'email') {
    const out = aws('sesv2', 'create-email-identity', { EmailIdentity: domain })
    for (const token of out.DkimAttributes?.Tokens ?? [])
      console.info(
        'CNAME',
        token + '._domainkey.' + domain,
        token + '.dkim.amazonses.com',
      )
  } else throw Error('Choose budget, storage, email, policy or instance')
}
