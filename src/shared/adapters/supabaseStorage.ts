import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DependencyUnavailableError } from "../errors";
import type {
  ObjectMetadata,
  ObjectStorage,
  SignedUrlResult,
} from "./storage";

/**
 * Supabase Storage Adapter.
 * Enables direct-to-storage uploads from client browser, completely bypassing
 * Vercel Serverless Function 4.5MB payload limits, and provides secure signed URLs.
 */
export class SupabaseObjectStorage implements ObjectStorage {
  private readonly supabase: SupabaseClient;

  constructor(
    supabaseUrl: string,
    supabaseServiceKey: string,
    private readonly bucketName = "papers",
  ) {
    this.supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false },
    });
  }

  async getSignedUploadUrl(
    key: string,
    _contentType: string,
    _contentLength: number,
    ttlSeconds = 300,
  ): Promise<SignedUrlResult> {
    try {
      const { data, error } = await this.supabase.storage
        .from(this.bucketName)
        .createSignedUploadUrl(key, { upsert: true });

      if (error || !data) {
        throw new Error(error?.message ?? "Failed to create signed upload URL");
      }

      return {
        url: data.signedUrl,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      };
    } catch {
      throw new DependencyUnavailableError("supabase-storage");
    }
  }

  async getSignedDownloadUrl(key: string, ttlSeconds = 60): Promise<SignedUrlResult> {
    try {
      const { data, error } = await this.supabase.storage
        .from(this.bucketName)
        .createSignedUrl(key, ttlSeconds);

      if (error || !data) {
        throw new Error(error?.message ?? "Failed to create signed download URL");
      }

      return {
        url: data.signedUrl,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      };
    } catch {
      throw new DependencyUnavailableError("supabase-storage");
    }
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    const { error } = await this.supabase.storage.from(this.bucketName).upload(key, body, {
      contentType,
      upsert: true,
    });
    if (error) {
      throw new Error(`Supabase upload failed: ${error.message}`);
    }
  }

  async getObject(key: string): Promise<Buffer> {
    const { data, error } = await this.supabase.storage.from(this.bucketName).download(key);
    if (error || !data) {
      throw new Error(`Supabase download failed: ${error?.message}`);
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async headObject(key: string): Promise<ObjectMetadata | null> {
    try {
      const lastSlash = key.lastIndexOf("/");
      const dir = lastSlash >= 0 ? key.slice(0, lastSlash) : "";
      const fileName = lastSlash >= 0 ? key.slice(lastSlash + 1) : key;
      const { data, error } = await this.supabase.storage.from(this.bucketName).list(dir, {
        search: fileName,
      });
      if (error || !data || data.length === 0) return null;
      const file = data.find((entry) => entry.name === fileName);
      if (!file) return null;
      return {
        contentLength: file.metadata?.size ?? 0,
        contentType: file.metadata?.mimetype ?? "application/pdf",
      };
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.supabase.storage.from(this.bucketName).remove([key]);
  }
}
