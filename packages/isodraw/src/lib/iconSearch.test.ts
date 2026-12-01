import { describe, expect, it } from 'vitest';
import { iconScore, searchIcons } from './iconSearch';

const icon = (name: string, category = '') => ({ id: name, name, src: '', category });
const lib = [
  icon('Amazon Simple Storage Service', 'Services'),
  icon('Amazon RDS', 'Services'),
  icon('Amazon Aurora PostgreSQL Instance', 'Resources'),
  icon('Amazon Elastic Kubernetes Service', 'Services'),
  icon('Amazon EKS Cloud', 'Resources'),
  icon('Amazon Managed Streaming for Apache Kafka', 'Services'),
  icon('Amazon ElastiCache for Redis', 'Resources'),
  icon('Amazon CloudFront', 'Services'),
];

describe('iconScore', () => {
  it('matches every typed word', () => {
    expect(iconScore(icon('Amazon RDS'), 'rds')).toBeGreaterThan(0);
    expect(iconScore(icon('Amazon RDS'), 'rds kafka')).toBe(0);
  });
  it('ranks a name that starts with the word above one that contains it', () => {
    expect(iconScore(icon('Amazon EKS Cloud'), 'eks')).toBeGreaterThan(iconScore(icon('Amazon Elastic Kubernetes Service'), 'eks'));
  });
});

describe('searchIcons', () => {
  it('finds databases for "postgres"', () => {
    const names = searchIcons(lib, 'postgres').map((i) => i.name);
    expect(names[0]).toBe('Amazon Aurora PostgreSQL Instance');
    expect(names).toContain('Amazon RDS');
  });
  it('knows k8s, kafka, redis and cdn', () => {
    expect(searchIcons(lib, 'k8s').map((i) => i.name)).toContain('Amazon Elastic Kubernetes Service');
    expect(searchIcons(lib, 'kafka')[0].name).toBe('Amazon Managed Streaming for Apache Kafka');
    expect(searchIcons(lib, 'redis')[0].name).toBe('Amazon ElastiCache for Redis');
    expect(searchIcons(lib, 'cdn')[0].name).toBe('Amazon CloudFront');
  });
  it('returns everything for an empty search', () => {
    expect(searchIcons(lib, ' ')).toHaveLength(lib.length);
  });
});
