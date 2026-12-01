import { afterEach, describe, expect, it, vi } from 'vitest';
import { diagramImages, humanizeIconName, iconColor, isUserImage, loadAwsIconLibrary, loadAzureIconLibrary, loadGcpIconLibrary, loadLucideIconLibrary, withIconColor } from './icons';

/** Stub `fetch` with a JSON body per URL substring; anything else is a 404. */
function stubFetch(routes: Record<string, unknown>) {
  const fetch = vi.fn(async (url: string) => {
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (key === undefined) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(routes[key]), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('humanizeIconName', () => {
  it.each([
    ['AmazonEC2.svg', 'Amazon EC2'],
    ['AWSLambda.svg', 'AWS Lambda'],
    ['AmazonDynamoDB.svg', 'Amazon DynamoDB'],
    ['AmazonCloudFront.svg', 'Amazon CloudFront'],
    ['ElasticLoadBalancingApplicationLoadBalancer.svg', 'Elastic Load Balancing Application Load Balancer'],
    ['AmazonManagedStreamingforApacheKafka.svg', 'Amazon Managed Streaming for Apache Kafka'],
    ['AmazonFSxforNetAppONTAP.svg', 'Amazon FSx for NetApp ONTAP'],
    ['AWSCostandUsageReport.svg', 'AWS Cost and Usage Report'],
    ['AWSToolsandSDKs.svg', 'AWS Tools and SDKs'],
    ['PyTorchonAWS.svg', 'PyTorch on AWS'],
    ['RedHatOpenShiftServiceonAWS.svg', 'Red Hat OpenShift Service on AWS'],
    ['InternetofThings.svg', 'Internet of Things'],
    ['AmazonEC2InstancewithCloudWatch.svg', 'Amazon EC2 Instance with CloudWatch'],
    ['AmazonElastiCacheElastiCacheforRedis.svg', 'Amazon ElastiCache for Redis'],
    ['AWSLambdaLambdaFunction.svg', 'AWS Lambda Function'],
    ['AmazonAuroraAmazonAuroraInstancealternate.svg', 'Amazon Aurora Instance (alternate)'],
    ['AmazonRoute53HostedZone.svg', 'Amazon Route 53 Hosted Zone'],
    ['AWSIoTSiteWiseAsset.svg', 'AWS IoT SiteWise Asset'],
    ['ApplicationIntegration.svg', 'Application Integration'],
    ['AWSCommandLineInterface.svg', 'AWS Command Line Interface'],
  ])('%s → %s', (file, name) => {
    expect(humanizeIconName(file)).toBe(name);
  });
});

describe('loadAwsIconLibrary', () => {
  it('lists the chosen folders in order, with CDN URLs', async () => {
    stubFetch({
      'data.jsdelivr.com': {
        files: [
          { name: '/icons/resource/AmazonS3Bucket.svg' },
          { name: '/icons/architecture-service/AWSLambda.svg' },
          { name: '/icons/architecture-service/AmazonEC2.svg' },
          { name: '/icons/unused/Thing.svg' },
          { name: '/README.md' },
        ],
      },
    });
    const lib = await loadAwsIconLibrary({ version: '9.9.9' });
    expect(lib.id).toBe('aws');
    expect(lib.icons.map((i) => [i.name, i.category])).toEqual([
      ['Amazon EC2', 'Services'],
      ['AWS Lambda', 'Services'],
      ['Amazon S3 Bucket', 'Resources'],
    ]);
    expect(lib.icons[1].src).toBe('https://cdn.jsdelivr.net/npm/aws-icons@9.9.9/icons/architecture-service/AWSLambda.svg');
  });

  it('fails when the listing cannot be fetched', async () => {
    stubFetch({});
    await expect(loadAwsIconLibrary()).rejects.toThrow(/Could not list AWS icons \(404\)/);
  });
});

describe('loadGcpIconLibrary', () => {
  const products = {
    width: 24,
    height: 24,
    icons: {
      'cloud-sql': { body: '<path d="M0 0"/>' },
      'vertex-ai': { body: '<path d="M1 1"/>', width: 32 },
    },
  };
  const core = [
    { key: 'bigquery-512-color', source: 'product' },
    { key: 'networking-512-color', source: 'category' },
    { key: 'newthing-512-color-rgb', source: 'product' },
  ];

  it('combines the core and product sets, named and grouped', async () => {
    stubFetch({ 'icons-gcp': products, 'icons-metadata.json': core });
    const lib = await loadGcpIconLibrary();
    expect(lib.icons.map((i) => [i.name, i.category])).toEqual([
      ['BigQuery', 'Core products'],
      ['Newthing', 'Core products'],
      ['Cloud SQL', 'Products'],
      ['Vertex AI', 'Products'],
      ['Networking', 'Categories'],
    ]);
  });

  it('turns Iconify icons into standalone SVG data URLs', async () => {
    stubFetch({ 'icons-gcp': products, 'icons-metadata.json': core });
    const lib = await loadGcpIconLibrary();
    const svg = decodeURIComponent(lib.icons.find((i) => i.name === 'Vertex AI')!.src.replace('data:image/svg+xml,', ''));
    expect(svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 24" width="128" height="96"><path d="M1 1"/></svg>');
  });

  it('still loads the products when the core set is unavailable', async () => {
    stubFetch({ 'icons-gcp': products });
    const lib = await loadGcpIconLibrary();
    expect(lib.icons.map((i) => i.name)).toEqual(['Cloud SQL', 'Vertex AI']);
  });

  it('fails when the product set cannot be fetched', async () => {
    stubFetch({ 'icons-metadata.json': core });
    await expect(loadGcpIconLibrary()).rejects.toThrow(/Could not load GCP icons/);
  });
});

describe('loadAzureIconLibrary', () => {
  it('sorts by category with the catch-all categories last', async () => {
    stubFetch({
      'pack.json': {
        icons: {
          a: { file: 'a.svg', title: 'Help', category: 'General' },
          b: { file: 'b.svg', title: 'Virtual Machine', category: 'Compute' },
          c: { file: 'c.svg', title: 'App Service', category: 'Compute' },
          d: { file: 'd.svg', title: 'Blob', category: 'Storage' },
        },
      },
    });
    const lib = await loadAzureIconLibrary();
    expect(lib.icons.map((i) => i.name)).toEqual(['App Service', 'Virtual Machine', 'Blob', 'Help']);
    expect(lib.icons[0]).toMatchObject({ id: 'azure:c', src: expect.stringMatching(/pack-azure@[\d.]+\/icons\/c\.svg$/) });
  });

  it('fails when the pack cannot be fetched', async () => {
    stubFetch({});
    await expect(loadAzureIconLibrary()).rejects.toThrow(/Could not load Azure icons/);
  });
});

describe('loadLucideIconLibrary', () => {
  it('lists every icon, drawn in blue and recolorable', async () => {
    stubFetch({
      '@iconify-json/lucide': {
        width: 24,
        height: 24,
        icons: { 'server-cog': { body: '<path stroke="currentColor" d="M1 1"/>' }, 'arrow-up': { body: '<path stroke="currentColor"/>' } },
      },
    });
    const lib = await loadLucideIconLibrary();
    expect(lib.id).toBe('lucide');
    expect(lib.icons.map((i) => i.name)).toEqual(['Arrow Up', 'Server Cog']);
    const src = lib.icons[1].src;
    expect(decodeURIComponent(src.replace('data:image/svg+xml,', ''))).toMatch(/^<svg [^>]*color="#2563eb"/);
    expect(iconColor(src)).toBe('#2563eb');
    const green = withIconColor(src, '#10b981');
    expect(iconColor(green)).toBe('#10b981');
    expect(decodeURIComponent(green)).toContain('stroke="currentColor" d="M1 1"');
  });

  it('fails clearly when the CDN does', async () => {
    stubFetch({});
    await expect(loadLucideIconLibrary()).rejects.toThrow(/Lucide/);
  });
});

describe('iconColor', () => {
  it('only reads SVG data URLs whose root sets a color', () => {
    expect(iconColor('https://x/icon.svg')).toBeNull();
    expect(iconColor('data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><path fill="#123456"/></svg>'))).toBeNull();
    expect(iconColor('data:image/png;base64,AAAA')).toBeNull();
    expect(withIconColor('https://x/icon.svg', '#10b981')).toBe('https://x/icon.svg');
  });
});

describe('the user\'s images', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const lucide = 'data:image/svg+xml,%3Csvg%20color%3D%22%232563eb%22%3E%3C%2Fsvg%3E';
  const aws = 'https://cdn.jsdelivr.net/npm/aws-icons@3.3.0/icons/architecture-service/AmazonCognito.svg';

  it('tells uploads and links from library icons', () => {
    expect(isUserImage(png)).toBe(true);
    expect(isUserImage('https://example.com/logo.png')).toBe(true);
    expect(isUserImage(lucide)).toBe(false);
    expect(isUserImage(aws)).toBe(false);
    expect(isUserImage('isodraw:server')).toBe(false);
    expect(isUserImage(undefined)).toBe(false);
  });

  it('lists the images placed in a diagram and its detail diagrams, once each', () => {
    const img = (id: string, src: string, label?: string) => ({ id, kind: 'image' as const, x: 0, y: 0, z: 0, w: 2, d: 2, h: 0.35, color: '#fff', src, label });
    const d = {
      version: 1 as const,
      nodes: [
        img('a', png, 'Logo'),
        img('b', aws),
        { ...img('c', lucide), detail: { version: 1 as const, nodes: [img('d', png), img('e', 'https://example.com/x.svg')], edges: [] } },
      ],
      edges: [],
    };
    expect(diagramImages(d).map((i) => [i.name, i.src])).toEqual([
      ['Logo', png],
      ['Image', 'https://example.com/x.svg'],
    ]);
  });
});
