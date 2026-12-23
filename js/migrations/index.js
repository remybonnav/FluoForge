/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Project format migrations. `state.schema` is the format version of a saved figure state
   (docs/PROJECT-FORMAT.md). Every format change bumps CURRENT_SCHEMA and adds exactly one
   migration here, from the previous schema to the new one; loading runs the chain from the
   file's schema up to CURRENT_SCHEMA. Migrations are pure functions on plain JSON, so they can be
   tested alone (tests/migrations-regression.mjs). Never delete or edit a released migration. */
import { migrate as schema0to1 } from './schema-0-to-1.js';
import { migrate as schema1to2 } from './schema-1-to-2.js';
import { migrate as schema2to3 } from './schema-2-to-3.js';
import { migrate as schema3to4 } from './schema-3-to-4.js';
import { migrate as schema4to5 } from './schema-4-to-5.js';
import { migrate as schema5to6 } from './schema-5-to-6.js';
import { migrate as schema6to7 } from './schema-6-to-7.js';
import { migrate as schema7to8 } from './schema-7-to-8.js';
import { migrate as schema8to9 } from './schema-8-to-9.js';
import { migrate as schema9to10 } from './schema-9-to-10.js';
import { migrate as schema10to11 } from './schema-10-to-11.js';
import { migrate as schema11to12 } from './schema-11-to-12.js';
import { migrate as schema12to13 } from './schema-12-to-13.js';
import { migrate as schema13to14 } from './schema-13-to-14.js';
import { migrate as schema14to15 } from './schema-14-to-15.js';
import { migrate as schema15to16 } from './schema-15-to-16.js';
import { migrate as schema16to17 } from './schema-16-to-17.js';

export const CURRENT_SCHEMA = 17;

export const MIGRATIONS = [
  { from: 0, to: 1, file: 'schema-0-to-1.js', migrate: schema0to1 },
  { from: 1, to: 2, file: 'schema-1-to-2.js', migrate: schema1to2 },
  { from: 2, to: 3, file: 'schema-2-to-3.js', migrate: schema2to3 },
  { from: 3, to: 4, file: 'schema-3-to-4.js', migrate: schema3to4 },
  { from: 4, to: 5, file: 'schema-4-to-5.js', migrate: schema4to5 },
  { from: 5, to: 6, file: 'schema-5-to-6.js', migrate: schema5to6 },
  { from: 6, to: 7, file: 'schema-6-to-7.js', migrate: schema6to7 },
  { from: 7, to: 8, file: 'schema-7-to-8.js', migrate: schema7to8 },
  { from: 8, to: 9, file: 'schema-8-to-9.js', migrate: schema8to9 },
  { from: 9, to: 10, file: 'schema-9-to-10.js', migrate: schema9to10 },
  { from: 10, to: 11, file: 'schema-10-to-11.js', migrate: schema10to11 },
  { from: 11, to: 12, file: 'schema-11-to-12.js', migrate: schema11to12 },
  { from: 12, to: 13, file: 'schema-12-to-13.js', migrate: schema12to13 },
  { from: 13, to: 14, file: 'schema-13-to-14.js', migrate: schema13to14 },
  { from: 14, to: 15, file: 'schema-14-to-15.js', migrate: schema14to15 },
  { from: 15, to: 16, file: 'schema-15-to-16.js', migrate: schema15to16 },
  { from: 16, to: 17, file: 'schema-16-to-17.js', migrate: schema16to17 }
];

/** States written before the schema field was checked always said 1; a missing schema means 1. */
export const schemaOf = state => (Number.isInteger(state?.schema) ? state.schema : 1);

/**
 * Brings `state` up to CURRENT_SCHEMA. Returns { state, from, to, applied, newer }.
 * The input is never modified. A state from a newer format (schema > CURRENT_SCHEMA) is returned
 * unchanged with `newer: true`: this version loads what it understands and keeps the rest.
 */
export const migrateState = state => migrateWith(state, MIGRATIONS, CURRENT_SCHEMA);

/** The chain itself, with the list of migrations as a parameter so a gap can be tested. */
export function migrateWith(state, migrations, current) {
  const from = schemaOf(state);
  if (from > current) return { state, from, to: from, applied: [], newer: true };
  let result = state, schema = from;
  const applied = [];
  while (schema < current) {
    const step = migrations.find(m => m.from === schema);
    if (!step) throw new Error(`No migration from project format ${schema} to ${schema + 1}. This project cannot be opened.`);
    result = step.migrate(result);
    if (schemaOf(result) !== step.to) throw new Error(`Migration ${step.file} did not produce format ${step.to}.`);
    applied.push(step.file);
    schema = step.to;
  }
  return { state: result, from, to: schema, applied, newer: false };
}
