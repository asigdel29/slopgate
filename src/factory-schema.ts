// A dependency-free validator for the closed schema vocabulary used by factory v1.
// Not a general JSON Schema implementation. Schemas are shipped package assets.
import { readFile, lstat } from "node:fs/promises";
import { join } from "node:path";
import { PACKAGE_DIR, isRecord } from "./config.ts";

type Schema = {
	type?: string | string[];
	const?: unknown;
	enum?: unknown[];
	properties?: Record<string, Schema>;
	required?: string[];
	additionalProperties?: boolean;
	items?: Schema;
	minItems?: number;
	uniqueItems?: boolean;
	minLength?: number;
	pattern?: string;
	minimum?: number;
};

function matchesType(value: unknown, type: string): boolean {
	if (type === "null") return value === null;
	if (type === "object") return isRecord(value);
	if (type === "array") return Array.isArray(value);
	if (type === "integer") return typeof value === "number" && Number.isSafeInteger(value);
	if (type === "number") return typeof value === "number" && Number.isFinite(value);
	return typeof value === type;
}

function fail(path: string, reason: string): never {
	throw new Error(`${path}: ${reason}`);
}

function validateIdentity(value: unknown, schema: Schema, path: string): void {
	const types = typeof schema.type === "string" ? [schema.type] : schema.type;
	if (types && !types.some((type) => matchesType(value, type))) {
		fail(path, `expected ${types.join(" or ")}`);
	}
	if (Object.hasOwn(schema, "const") && value !== schema.const) {
		fail(path, "unexpected constant");
	}
	if (schema.enum && !schema.enum.includes(value)) fail(path, "unexpected value");
}

function validateScalar(value: unknown, schema: Schema, path: string): void {
	if (typeof value === "string") {
		if (value.length < (schema.minLength ?? 0)) fail(path, "string is empty");
		if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
			fail(path, "invalid string format");
		}
	}
	if (typeof value === "number" && value < (schema.minimum ?? -Infinity)) {
		fail(path, "below minimum");
	}
}

function validateArray(value: unknown[], schema: Schema, path: string): void {
	if (value.length < (schema.minItems ?? 0)) fail(path, "too few items");
	if (
		schema.uniqueItems &&
		new Set(value.map((item) => JSON.stringify(item))).size !== value.length
	) {
		fail(path, "duplicate items");
	}
	const child = schema.items;
	if (child) value.forEach((item, index) => validate(item, child, `${path}[${index}]`));
}

function validateObject(value: Record<string, unknown>, schema: Schema, path: string): void {
	for (const key of schema.required ?? []) {
		if (!Object.hasOwn(value, key)) fail(path, `missing ${key}`);
	}
	for (const [key, item] of Object.entries(value)) {
		const child = schema.properties?.[key];
		if (child) validate(item, child, `${path}.${key}`);
		else if (schema.additionalProperties === false) fail(path, `unknown key ${key}`);
	}
}

function validate(value: unknown, schema: Schema, path: string): void {
	validateIdentity(value, schema, path);
	if (value === null) return;
	validateScalar(value, schema, path);
	if (Array.isArray(value)) validateArray(value, schema, path);
	if (isRecord(value)) validateObject(value, schema, path);
}

export async function readJson(path: string): Promise<unknown> {
	const stat = await lstat(path);
	if (!stat.isFile() || stat.size > 1024 * 1024) {
		throw new Error(`${path}: expected a regular file at most 1 MiB`);
	}
	return JSON.parse(await readFile(path, "utf8")) as unknown;
}

export async function document<T>(
	kind: "adoption" | "task" | "evidence",
	path: string,
): Promise<T> {
	const value = await readJson(path);
	const schema = await readJson(join(PACKAGE_DIR, "factory/schemas", `${kind}.v1.schema.json`));
	validate(value, schema as Schema, kind);
	return value as T;
}
