<!--
Copyright (c) 2026 Sidero Labs, Inc.

Use of this software is governed by the Business Source License
included in the LICENSE file.
-->
<script setup lang="ts">
import * as monaco from 'monaco-editor'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

import TButton from '@/components/Button/TButton.vue'
import Modal from '@/components/Modals/Modal.vue'
import TAlert from '@/components/TAlert.vue'
import TInput from '@/components/TInput/TInput.vue'
import {
  fetchGitHubFile,
  getRememberedRepo,
  getSessionPat,
  GitHubFetchError,
  setRememberedRepo,
  setSessionPat,
} from '@/methods/github'

interface Props {
  currentContent: string
}

const { currentContent } = defineProps<Props>()

const emit = defineEmits<{
  apply: [content: string, provenance: { repo: string; path: string; sha: string }]
}>()

const open = defineModel<boolean>('open', { default: false })

const initialPat = getSessionPat()

const repo = ref(getRememberedRepo())
const path = ref('')
const pat = ref(initialPat)
const showPatField = ref(!!initialPat)

const loading = ref(false)
const error = ref<GitHubFetchError | null>(null)
const fetchedContent = ref<string | null>(null)
const fetchedSha = ref<string | null>(null)

const diffContainer = useTemplateRef<HTMLDivElement>('diffContainer')
let diffEditorInstance: monaco.editor.IStandaloneDiffEditor | undefined

const canFetch = computed(
  () => repo.value.trim() !== '' && path.value.trim() !== '' && !loading.value,
)

const errorMessage = computed(() => error.value?.message ?? '')

async function doFetch() {
  if (!canFetch.value) return

  loading.value = true
  error.value = null
  fetchedContent.value = null
  fetchedSha.value = null

  try {
    const file = await fetchGitHubFile(repo.value.trim(), path.value.trim(), pat.value || undefined)

    fetchedContent.value = file.content
    fetchedSha.value = file.sha
    setRememberedRepo(repo.value.trim())
  } catch (e) {
    error.value =
      e instanceof GitHubFetchError
        ? e
        : new GitHubFetchError('network', "Couldn't reach GitHub. Check your connection.")

    // GitHub returns 404 (not 403) for a private repo the caller can't see, so a bare
    // "not found" is the same signal as "you might need a token" — reveal the field
    // rather than making the operator guess why the fetch failed.
    if (error.value.kind === 'not-found' || error.value.kind === 'invalid-token') {
      showPatField.value = true
    }
  } finally {
    loading.value = false
  }
}

watch(pat, (val) => setSessionPat(val))

watch([diffContainer, fetchedContent], async ([container, content]) => {
  if (!container) return

  await nextTick()

  const modified = monaco.editor.createModel(
    content ?? '',
    'yaml',
    monaco.Uri.parse(`inmemory://github-import-modified-${Date.now()}.yaml`),
  )
  const original = monaco.editor.createModel(
    currentContent,
    'yaml',
    monaco.Uri.parse(`inmemory://github-import-original-${Date.now()}.yaml`),
  )

  diffEditorInstance ??= monaco.editor.createDiffEditor(container, {
    theme: 'sidero',
    readOnly: true,
    renderSideBySide: true,
    automaticLayout: true,
    fontSize: 14,
    minimap: { enabled: false },
  })

  const oldModel = diffEditorInstance.getModel()

  diffEditorInstance.setModel({ original, modified })

  oldModel?.original.dispose()
  oldModel?.modified.dispose()
})

watch(open, (isOpen) => {
  if (isOpen) return

  // Reset per-fetch state on close; keep the remembered repo (localStorage) and PAT
  // (sessionStorage) so the next import doesn't start from scratch.
  fetchedContent.value = null
  fetchedSha.value = null
  error.value = null
  path.value = ''

  diffEditorInstance?.dispose()
  diffEditorInstance = undefined
})

function applyImport() {
  if (fetchedContent.value === null || !fetchedSha.value) return

  emit('apply', fetchedContent.value, {
    repo: repo.value.trim(),
    path: path.value.trim(),
    sha: fetchedSha.value,
  })

  open.value = false
}
</script>

<template>
  <Modal
    v-model:open="open"
    title="Import from GitHub"
    action-label="Import"
    :action-disabled="fetchedContent === null"
    :loading="loading"
    disable-content-padding
    content-class="w-3xl max-w-screen"
    @confirm="applyImport"
  >
    <template #description>Browse a repo file, review the diff, and import it</template>

    <div class="flex flex-col gap-3">
      <div class="flex justify-end px-8">
        <TButton
          is="a"
          href="https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens"
          rel="noopener noreferrer"
          target="_blank"
          icon="question"
          variant="subtle"
          size="xs"
          icon-position="left"
        >
          PAT Docs
        </TButton>
      </div>

      <div class="flex flex-col gap-3 px-8">
        <TInput v-model="repo" title="GitHub repo" placeholder="owner/repo" @blur="doFetch" />
        <TInput
          v-model="path"
          title="File path"
          placeholder="patches/example.yaml"
          @blur="doFetch"
        />
        <TInput
          v-if="showPatField"
          v-model="pat"
          title="GitHub token"
          type="password"
          placeholder="fine-grained, read-only, single-repo"
          @blur="doFetch"
        />

        <TAlert v-if="error" type="error" :title="errorMessage" />
      </div>

      <div
        v-if="fetchedContent === null"
        class="flex h-80 w-full items-center justify-center bg-naturals-n2 text-sm text-naturals-n8"
      >
        Enter a file path above to preview the change.
      </div>
      <div v-else ref="diffContainer" class="h-80 w-full bg-naturals-n2"></div>
    </div>
  </Modal>
</template>
