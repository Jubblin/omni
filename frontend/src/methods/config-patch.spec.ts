// Copyright (c) 2026 Sidero Labs, Inc.
//
// Use of this software is governed by the Business Source License
// included in the LICENSE file.
import { describe, expect, test } from 'vitest'

import type { Resource } from '@/api/grpc'
import type { ConfigPatchSpec } from '@/api/omni/specs/omni.pb'
import {
  ConfigPatchDescription,
  ConfigPatchImportedFrom,
  ConfigPatchName,
  LabelDisabled,
} from '@/api/resources'

import { applyConfigPatchFields, isConfigPatchDisabled } from './config-patch'

function patch(
  overrides: Partial<Resource<ConfigPatchSpec>['metadata']> = {},
): Resource<ConfigPatchSpec> {
  return {
    metadata: {
      namespace: 'default',
      type: 'ConfigPatches.omni.sidero.dev',
      id: 'test',
      ...overrides,
    },
    spec: {},
  }
}

describe('applyConfigPatchFields', () => {
  test('sets data, name, and description', () => {
    const result = applyConfigPatchFields(patch(), {
      data: 'machine: {}',
      name: 'My Patch',
      description: 'A description',
      enabled: true,
    })

    expect(result.spec.data).toBe('machine: {}')
    expect(result.metadata.annotations?.[ConfigPatchName]).toBe('My Patch')
    expect(result.metadata.annotations?.[ConfigPatchDescription]).toBe('A description')
  })

  test('clears name/description annotations when the fields are empty', () => {
    const existing = patch({
      annotations: { [ConfigPatchName]: 'Old Name', [ConfigPatchDescription]: 'Old Description' },
    })

    const result = applyConfigPatchFields(existing, {
      data: '',
      name: '',
      description: '',
      enabled: true,
    })

    expect(result.metadata.annotations?.[ConfigPatchName]).toBeUndefined()
    expect(result.metadata.annotations?.[ConfigPatchDescription]).toBeUndefined()
  })

  test('sets the LabelDisabled label when enabled is false, clears it when true', () => {
    const disabled = applyConfigPatchFields(patch(), {
      data: '',
      name: '',
      description: '',
      enabled: false,
    })

    expect(disabled.metadata.labels?.[LabelDisabled]).toBe('')

    const reEnabled = applyConfigPatchFields(disabled, {
      data: '',
      name: '',
      description: '',
      enabled: true,
    })

    expect(reEnabled.metadata.labels?.[LabelDisabled]).toBeUndefined()
  })

  // REGRESSION (T4, mandatory per plan-eng-review): a hand-edit-only save — no GitHub
  // import used this session — must never write the import-provenance annotation.
  test('does not write the imported-from annotation when importedFrom is not provided', () => {
    const result = applyConfigPatchFields(patch(), {
      data: 'machine: {}',
      name: '',
      description: '',
      enabled: true,
    })

    expect(result.metadata.annotations?.[ConfigPatchImportedFrom]).toBeUndefined()
  })

  // REGRESSION (T4): a patch that already carries import provenance from a PRIOR save
  // must keep it untouched on a later hand-edit-only save (importedFrom undefined this
  // time) — the annotation is a point-in-time record, never auto-cleared by an edit
  // that isn't itself a new import. See Design Review Additions / Premise 5.
  test('leaves an existing imported-from annotation untouched on a hand-edit-only save', () => {
    const existing = patch({
      annotations: { [ConfigPatchImportedFrom]: 'owner/repo#patches/old.yaml@aaa1111' },
    })

    const result = applyConfigPatchFields(existing, {
      data: 'machine: { hand: edited }',
      name: '',
      description: '',
      enabled: true,
    })

    expect(result.metadata.annotations?.[ConfigPatchImportedFrom]).toBe(
      'owner/repo#patches/old.yaml@aaa1111',
    )
  })

  test('writes the imported-from annotation as repo#path@sha when importedFrom is provided', () => {
    const result = applyConfigPatchFields(patch(), {
      data: 'machine: {}',
      name: '',
      description: '',
      enabled: true,
      importedFrom: { repo: 'owner/repo', path: 'patches/gpu-nodes.yaml', sha: 'a1b2c3d' },
    })

    expect(result.metadata.annotations?.[ConfigPatchImportedFrom]).toBe(
      'owner/repo#patches/gpu-nodes.yaml@a1b2c3d',
    )
  })

  test('a new import overwrites a prior import annotation', () => {
    const existing = patch({
      annotations: { [ConfigPatchImportedFrom]: 'owner/repo#patches/old.yaml@aaa1111' },
    })

    const result = applyConfigPatchFields(existing, {
      data: 'machine: {}',
      name: '',
      description: '',
      enabled: true,
      importedFrom: { repo: 'owner/repo', path: 'patches/new.yaml', sha: 'bbb2222' },
    })

    expect(result.metadata.annotations?.[ConfigPatchImportedFrom]).toBe(
      'owner/repo#patches/new.yaml@bbb2222',
    )
  })
})

describe('isConfigPatchDisabled', () => {
  test('is false when labels are undefined', () => {
    expect(isConfigPatchDisabled(undefined)).toBe(false)
  })

  test('is false when LabelDisabled is absent', () => {
    expect(isConfigPatchDisabled({})).toBe(false)
  })

  test('is true when LabelDisabled is present', () => {
    expect(isConfigPatchDisabled({ [LabelDisabled]: '' })).toBe(true)
  })
})
