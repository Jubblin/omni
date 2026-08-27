// Copyright (c) 2026 Sidero Labs, Inc.
//
// Use of this software is governed by the Business Source License
// included in the LICENSE file.

import { Runtime } from '@/api/common/omni.pb'
import { type Resource, ResourceService } from '@/api/grpc'
import type { ConfigPatchSpec } from '@/api/omni/specs/omni.pb'
import { withRuntime } from '@/api/options'
import {
  ConfigPatchDescription,
  ConfigPatchImportedFrom,
  ConfigPatchName,
  ConfigPatchType,
  DefaultNamespace,
  LabelDisabled,
} from '@/api/resources'

export function isConfigPatchDisabled(labels?: Record<string, string>) {
  return !!labels && LabelDisabled in labels
}

export interface ConfigPatchImportProvenance {
  repo: string
  path: string
  sha: string
}

export interface ConfigPatchFields {
  data: string
  name: string
  description: string
  enabled: boolean
  // Set only when a GitHub import was applied this editing session (see PatchEdit.vue) —
  // never inferred from the patch's existing annotations, so a prior import's provenance
  // is never re-written or cleared by an unrelated hand-edit save.
  importedFrom?: ConfigPatchImportProvenance
}

// Pure mutate-and-return so it's testable without mounting PatchEdit.vue or its
// composables (useResourceWatch, usePermissions, etc.) — see config-patch.spec.ts.
export function applyConfigPatchFields(
  patch: Resource<ConfigPatchSpec>,
  fields: ConfigPatchFields,
): Resource<ConfigPatchSpec> {
  patch.metadata.annotations ??= {}
  patch.metadata.labels ??= {}
  patch.spec.data = fields.data

  if (fields.name) {
    patch.metadata.annotations[ConfigPatchName] = fields.name
  } else {
    delete patch.metadata.annotations[ConfigPatchName]
  }

  if (fields.description) {
    patch.metadata.annotations[ConfigPatchDescription] = fields.description
  } else {
    delete patch.metadata.annotations[ConfigPatchDescription]
  }

  if (fields.importedFrom) {
    const { repo, path, sha } = fields.importedFrom

    patch.metadata.annotations[ConfigPatchImportedFrom] = `${repo}#${path}@${sha}`
  }

  if (fields.enabled) {
    delete patch.metadata.labels[LabelDisabled]
  } else {
    patch.metadata.labels[LabelDisabled] = ''
  }

  return patch
}

export async function setConfigPatchDisabled(id: string, disabled: boolean) {
  const patch = await ResourceService.Get<Resource<ConfigPatchSpec>>(
    {
      namespace: DefaultNamespace,
      type: ConfigPatchType,
      id,
    },
    withRuntime(Runtime.Omni),
  )

  patch.metadata.labels ||= {}

  if (disabled) {
    patch.metadata.labels[LabelDisabled] = ''
  } else {
    delete patch.metadata.labels[LabelDisabled]
  }

  await ResourceService.Update(patch, undefined, withRuntime(Runtime.Omni))
}
