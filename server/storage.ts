import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Config } from "./config";

/** Private file storage. Nothing in it is ever reachable except through the server's own check. */
export interface Storage {
  put(key: string, bytes: Uint8Array, type: string): Promise<void>;
  /** null when it isn't there. */
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}

export function onDisk(dir: string): Storage {
  const root = path.resolve(dir);
  const at = (key: string) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(root + path.sep)) throw new Error("bad key");
    return p;
  };
  return {
    async put(key, bytes) {
      await mkdir(path.dirname(at(key)), { recursive: true });
      await writeFile(at(key), bytes);
    },
    get: (key) => readFile(at(key)).catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return null; throw e; }),
    delete: (key) => rm(at(key), { force: true }),
  };
}

export function inS3(s3: NonNullable<Config["s3"]>): Storage {
  const client = new S3Client({ region: s3.region, endpoint: s3.endpoint, credentials: { accessKeyId: s3.accessKeyId, secretAccessKey: s3.secretAccessKey } });
  const at = (Key: string) => ({ Bucket: s3.bucket, Key });
  return {
    async put(key, bytes, type) { await client.send(new PutObjectCommand({ ...at(key), Body: bytes, ContentType: type })); },
    async get(key) {
      try {
        const r = await client.send(new GetObjectCommand(at(key)));
        return (await r.Body?.transformToByteArray()) ?? null;
      } catch (e) {
        if (e instanceof Error && e.name === "NoSuchKey") return null;
        throw e;
      }
    },
    async delete(key) { await client.send(new DeleteObjectCommand(at(key))); },
  };
}
