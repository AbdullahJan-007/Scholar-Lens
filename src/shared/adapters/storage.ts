import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { DependencyUnavailableError } from "../errors";

export interface SignedUrlResult {
  url: string;
  expiresAt: string;
}

export interface ObjectMetadata {
  contentLength: number;
  contentType: string;
}

export interface ObjectStorage {
  getSignedUploadUrl(
    key: string,
    contentType: string,
    contentLength: number,
    ttlSeconds?: number,
  ): Promise<SignedUrlResult>;
  getSignedDownloadUrl(key: string, ttlSeconds?: number): Promise<SignedUrlResult>;
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  headObject(key: string): Promise<ObjectMetadata | null>;
  deleteObject(key: string): Promise<void>;
}

/**
 * SEC-05: Generates workspace-isolated storage keys. Never uses client-supplied filenames.
 */
export function buildPaperStorageKey(workspaceId: string, paperId: string): string {
  return `ws/${workspaceId}/papers/${paperId}/original.pdf`;
}

export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;

  constructor(
    private readonly bucket: string,
    config: {
      endpoint: string;
      region: string;
      accessKeyId: string;
      secretAccessKey: string;
      forcePathStyle: boolean;
    },
  ) {
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async getSignedUploadUrl(
    key: string,
    contentType: string,
    contentLength: number,
    ttlSeconds = 300,
  ): Promise<SignedUrlResult> {
    try {
      const cmd = new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: contentLength,
      });
      const url = await getSignedUrl(this.client, cmd, { expiresIn: ttlSeconds });
      return { url, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
    } catch {
      throw new DependencyUnavailableError("object-storage");
    }
  }

  async getSignedDownloadUrl(key: string, ttlSeconds = 60): Promise<SignedUrlResult> {
    try {
      const cmd = new GetObjectCommand({ Bucket: this.bucket, Key: key });
      const url = await getSignedUrl(this.client, cmd, { expiresIn: ttlSeconds });
      return { url, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
    } catch {
      throw new DependencyUnavailableError("object-storage");
    }
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Empty object body for key ${key}`);
    return Buffer.from(bytes);
  }

  async headObject(key: string): Promise<ObjectMetadata | null> {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return {
        contentLength: res.ContentLength ?? 0,
        contentType: res.ContentType ?? "application/octet-stream",
      };
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

export class InMemoryObjectStorage implements ObjectStorage {
  private readonly store = new Map<string, { body: Buffer; contentType: string }>();

  async getSignedUploadUrl(
    key: string,
    _contentType: string,
    _contentLength: number,
    ttlSeconds = 300,
  ): Promise<SignedUrlResult> {
    return {
      url: `memory://upload/${encodeURIComponent(key)}`,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    };
  }

  async getSignedDownloadUrl(key: string, ttlSeconds = 60): Promise<SignedUrlResult> {
    return {
      url: `memory://download/${encodeURIComponent(key)}`,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    };
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    this.store.set(key, { body: Buffer.from(body), contentType });
  }

  async getObject(key: string): Promise<Buffer> {
    const entry = this.store.get(key);
    if (!entry) throw new Error(`Object not found: ${key}`);
    return Buffer.from(entry.body);
  }

  async headObject(key: string): Promise<ObjectMetadata | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    return { contentLength: entry.body.length, contentType: entry.contentType };
  }

  async deleteObject(key: string): Promise<void> {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }
}
