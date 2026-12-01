/**
 * Icon search: what people type ("postgres", "k8s", "kafka") matched against
 * cloud product names ("Amazon RDS", "Amazon EKS", "Amazon MSK"), ranked by
 * how well each icon's name fits.
 */
import type { IconDef } from './types';

/**
 * Words people search for, and the product and icon names they mean. Each
 * typed word may match itself or any of these.
 */
const SYNONYMS: Record<string, string[]> = {
  postgres: ['postgresql', 'rds', 'aurora', 'cloud sql', 'alloydb', 'database for postgresql', 'database'],
  postgresql: ['postgres', 'rds', 'aurora', 'cloud sql', 'alloydb'],
  mysql: ['rds', 'aurora', 'cloud sql', 'database for mysql', 'database'],
  sql: ['rds', 'aurora', 'cloud sql', 'sql database', 'database'],
  db: ['database', 'rds', 'dynamodb', 'cosmos', 'spanner', 'bigtable', 'firestore'],
  database: ['db', 'rds', 'aurora', 'dynamodb', 'cosmos', 'cloud sql', 'spanner'],
  nosql: ['dynamodb', 'cosmos', 'firestore', 'bigtable', 'documentdb', 'keyspaces'],
  mongo: ['documentdb', 'cosmos', 'database'],
  mongodb: ['documentdb', 'cosmos', 'database'],
  redis: ['elasticache', 'memorystore', 'cache for redis', 'memorydb', 'cache'],
  memcached: ['elasticache', 'memorystore', 'cache'],
  cache: ['elasticache', 'memorystore', 'redis', 'cdn', 'memory'],
  kafka: ['msk', 'managed streaming', 'event hubs', 'pub/sub', 'stream', 'queue'],
  stream: ['kinesis', 'msk', 'event hubs', 'dataflow', 'pub/sub', 'kafka'],
  queue: ['sqs', 'service bus', 'pub/sub', 'tasks', 'mq', 'storage queue'],
  pubsub: ['sns', 'pub/sub', 'event grid', 'eventbridge', 'topic'],
  topic: ['sns', 'pub/sub', 'event grid', 'service bus'],
  events: ['eventbridge', 'event grid', 'eventarc', 'event'],
  k8s: ['kubernetes', 'eks', 'gke', 'aks', 'cluster'],
  kubernetes: ['k8s', 'eks', 'gke', 'aks', 'cluster'],
  container: ['ecs', 'eks', 'fargate', 'cloud run', 'container apps', 'container instances', 'gke', 'aks'],
  docker: ['container', 'ecr', 'container registry', 'artifact registry'],
  registry: ['ecr', 'container registry', 'artifact registry'],
  serverless: ['lambda', 'functions', 'cloud run', 'fargate', 'function'],
  function: ['lambda', 'functions', 'cloud functions', 'function app'],
  faas: ['lambda', 'functions', 'cloud functions'],
  vm: ['ec2', 'compute engine', 'virtual machine', 'instance', 'server'],
  server: ['ec2', 'compute engine', 'virtual machine', 'instance'],
  compute: ['ec2', 'compute engine', 'virtual machine'],
  storage: ['s3', 'blob', 'cloud storage', 'bucket', 'efs', 'filestore', 'files'],
  bucket: ['s3', 'cloud storage', 'blob', 'storage'],
  blob: ['s3', 'cloud storage', 'storage account', 'blob storage'],
  files: ['efs', 'fsx', 'filestore', 'azure files', 'file'],
  cdn: ['cloudfront', 'cloud cdn', 'front door', 'content delivery'],
  dns: ['route 53', 'cloud dns', 'dns zone', 'domain'],
  lb: ['load balancer', 'elb', 'load balancing', 'application gateway', 'alb', 'nlb'],
  loadbalancer: ['load balancer', 'elb', 'load balancing', 'application gateway'],
  alb: ['application load balancer', 'load balancer', 'elastic load balancing'],
  gateway: ['api gateway', 'apigee', 'api management', 'nat gateway', 'application gateway'],
  api: ['api gateway', 'apigee', 'api management', 'appsync', 'endpoint'],
  graphql: ['appsync', 'api'],
  vpc: ['virtual private cloud', 'virtual network', 'vnet', 'network'],
  vnet: ['virtual network', 'vpc'],
  vpn: ['vpn gateway', 'client vpn', 'cloud vpn', 'site-to-site'],
  firewall: ['waf', 'network firewall', 'cloud armor', 'firewall manager', 'shield'],
  waf: ['firewall', 'cloud armor', 'web application firewall'],
  iam: ['identity and access management', 'identity', 'entra', 'active directory', 'roles'],
  auth: ['cognito', 'identity', 'entra', 'active directory', 'identity platform', 'iam', 'key'],
  sso: ['identity center', 'single sign-on', 'entra', 'active directory', 'identity'],
  idp: ['cognito', 'entra', 'identity platform', 'active directory', 'identity'],
  login: ['cognito', 'identity', 'entra', 'user'],
  secrets: ['secrets manager', 'key vault', 'secret manager', 'kms', 'key'],
  secret: ['secrets manager', 'key vault', 'secret manager', 'key'],
  kms: ['key management', 'key vault', 'cloud kms', 'key'],
  monitoring: ['cloudwatch', 'monitor', 'cloud monitoring', 'application insights', 'grafana', 'prometheus', 'dashboard'],
  logs: ['cloudwatch', 'log analytics', 'cloud logging', 'logging', 'cloudtrail'],
  logging: ['cloudwatch', 'log analytics', 'cloud logging', 'logs'],
  metrics: ['cloudwatch', 'monitor', 'prometheus', 'grafana', 'analytics'],
  tracing: ['x-ray', 'cloud trace', 'application insights', 'opentelemetry'],
  warehouse: ['redshift', 'bigquery', 'synapse', 'data warehouse'],
  datalake: ['lake formation', 'data lake', 's3', 'data lake storage'],
  etl: ['glue', 'data factory', 'dataflow', 'dataproc'],
  spark: ['emr', 'databricks', 'dataproc', 'synapse'],
  ml: ['sagemaker', 'vertex ai', 'machine learning', 'ai'],
  ai: ['bedrock', 'sagemaker', 'vertex ai', 'openai', 'cognitive services', 'ai foundry', 'machine learning'],
  llm: ['bedrock', 'vertex ai', 'openai', 'ai foundry', 'ai'],
  search: ['opensearch', 'cloudsearch', 'kendra', 'ai search', 'cognitive search', 'elasticsearch'],
  elasticsearch: ['opensearch', 'search'],
  email: ['ses', 'simple email', 'communication services', 'mail'],
  sms: ['sns', 'pinpoint', 'communication services', 'chat'],
  cron: ['eventbridge scheduler', 'cloud scheduler', 'scheduler', 'logic apps', 'clock'],
  scheduler: ['eventbridge scheduler', 'cloud scheduler', 'cron', 'clock'],
  workflow: ['step functions', 'logic apps', 'workflows', 'composer', 'airflow'],
  airflow: ['managed workflows', 'composer', 'workflow'],
  ci: ['codebuild', 'codepipeline', 'cloud build', 'devops', 'pipelines', 'code'],
  cicd: ['codebuild', 'codepipeline', 'cloud build', 'devops', 'pipelines'],
  git: ['codecommit', 'repos', 'source repositories', 'devops', 'code'],
  user: ['users', 'person', 'client', 'customer', 'team'],
  users: ['user', 'people', 'team', 'client'],
  client: ['user', 'browser', 'laptop', 'mobile', 'desktop'],
  mobile: ['phone', 'app', 'device', 'tablet', 'amplify'],
  web: ['browser', 'website', 'app service', 'static web', 'amplify', 'globe'],
  internet: ['globe', 'internet gateway', 'cloud'],
  iot: ['internet of things', 'iot core', 'iot hub', 'sensor', 'device'],
  backup: ['aws backup', 'backup vault', 'recovery services', 'backup and dr'],
  cost: ['cost explorer', 'billing', 'budgets', 'cost management', 'payment'],
  payment: ['payment card', 'card', 'billing'],
};

const norm = (s: string) => s.toLowerCase().replace(/[-_]+/g, ' ');

/** How well one term matches a name: 4 the whole name, 3 its start, 2 a word's start, 1 anywhere. */
function termScore(term: string, name: string): number {
  if (name === term) return 4;
  if (name.startsWith(term)) return 3;
  if (name.includes(` ${term}`) || name.includes(`(${term}`)) return 2;
  return name.includes(term) ? 1 : 0;
}

/**
 * How well an icon matches a search (0: not at all). Every typed word must
 * match the icon's name or category, itself or through a synonym; direct hits
 * on the name rank above synonyms and categories.
 */
export function iconScore(icon: Pick<IconDef, 'name' | 'category'>, query: string): number {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  // Product names carry their vendor ("Amazon EKS"), which shouldn't count against a start-of-name match.
  const name = norm(icon.name).replace(/^(amazon|aws|azure|google cloud|google|microsoft) /, '');
  const full = norm(icon.name);
  const cat = norm(icon.category ?? '');
  let total = 0;
  for (const w of words) {
    let best = Math.max(termScore(w, name), termScore(w, full) * 0.9) * 2;
    if (!best && cat.includes(w)) best = 1;
    if (!best || best < 4) {
      for (const syn of SYNONYMS[w] ?? []) {
        const s = Math.max(termScore(syn, name), termScore(syn, full) * 0.9);
        if (s) best = Math.max(best, s * 0.75);
      }
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** The icons that match, best first (ties keep the library's order). */
export function searchIcons(icons: IconDef[], query: string): IconDef[] {
  if (!query.trim()) return icons;
  return icons
    .map((i, k) => ({ i, k, s: iconScore(i, query) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.k - b.k)
    .map((r) => r.i);
}
