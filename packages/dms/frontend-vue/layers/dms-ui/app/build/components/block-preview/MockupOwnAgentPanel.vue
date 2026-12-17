<script setup lang="ts">
import { useCopyFeedback } from "../../composables/clipboard/useCopyFeedback";
import {
  AGENT_INSTALL_DOCS_URL,
  AGENT_INSTALLS,
  namePlaceholder,
  type OwnAgentPrompt,
} from "../../mockups/ownAgent";

/**
 * How to work a mockup with the developer's own coding agent (Claude Code,
 * Codex) instead of the DMS assistant: the commands that install the
 * AntelopeJS plugin, a prompt to copy for each thing the agent can do, and
 * where to run it. The prompts name the mockup the panel is opened on; with
 * `isGeneral`, they name a placeholder the developer fills in.
 */
const { prompts, isGeneral = false } = defineProps<{
  prompts: readonly OwnAgentPrompt[];
  isGeneral?: boolean;
}>();

const { t } = useI18n();
const { copyText, isCopied, iconOf } = useCopyFeedback<string>();
</script>

<template>
  <div class="space-y-4 text-sm" data-dms-mockup-own-agent-panel>
    <p class="text-muted text-xs">{{ t("dms.mockup.agent_intro") }}</p>

    <section class="space-y-2" data-dms-mockup-own-agent-install-section>
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-highlighted text-xs font-semibold">
          {{ t("dms.mockup.agent_install_title") }}
        </h3>
        <ULink
          :to="AGENT_INSTALL_DOCS_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="text-primary text-xs underline"
          data-dms-mockup-own-agent-docs
        >
          {{ t("dms.mockup.agent_install_docs") }}
        </ULink>
      </div>
      <div
        v-for="install in AGENT_INSTALLS"
        :key="install.agent"
        class="flex items-start gap-2"
        :data-dms-mockup-own-agent-install="install.agent"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <span class="text-muted block text-xs">{{ install.label }}</span>
          <code
            class="border-default bg-default border-thin block overflow-x-auto rounded-md px-2 py-1 font-mono text-xs whitespace-pre"
            data-dms-mockup-own-agent-text
            v-text="install.commands.join('\n')"
          />
        </div>
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          :icon="iconOf(`install:${install.agent}`)"
          :aria-label="`${t('dms.mockup.copy')}: ${install.label}`"
          data-dms-mockup-own-agent-copy
          @click="
            copyText(install.commands.join('\n'), `install:${install.agent}`)
          "
        >
          {{
            isCopied(`install:${install.agent}`)
              ? t("dms.mockup.copied")
              : t("dms.mockup.copy")
          }}
        </UButton>
      </div>
    </section>

    <section class="space-y-2" data-dms-mockup-own-agent-prompts>
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t("dms.mockup.agent_prompts_title") }}
      </h3>
      <p v-if="isGeneral" class="text-muted text-xs">
        {{
          t("dms.mockup.agent_prompts_general", {
            placeholder: namePlaceholder(t),
          })
        }}
      </p>
      <div
        v-for="prompt in prompts"
        :key="prompt.kind"
        class="flex items-start gap-2"
        :data-dms-mockup-own-agent-prompt="prompt.kind"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <span class="text-muted block text-xs">
            {{ t(`dms.mockup.agent_prompt_${prompt.kind.replace("-", "_")}`) }}
          </span>
          <code
            class="border-default bg-default border-thin block rounded-md px-2 py-1 font-mono text-xs break-words whitespace-pre-wrap"
            data-dms-mockup-own-agent-text
            v-text="prompt.text"
          />
        </div>
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          :icon="iconOf(`prompt:${prompt.kind}`)"
          :aria-label="`${t('dms.mockup.copy')}: ${t(`dms.mockup.agent_prompt_${prompt.kind.replace('-', '_')}`)}`"
          data-dms-mockup-own-agent-copy
          @click="copyText(prompt.text, `prompt:${prompt.kind}`)"
        >
          {{
            isCopied(`prompt:${prompt.kind}`)
              ? t("dms.mockup.copied")
              : t("dms.mockup.copy")
          }}
        </UButton>
      </div>
    </section>

    <p class="text-muted text-xs" data-dms-mockup-own-agent-run-in>
      {{ t("dms.mockup.agent_run_in") }}
    </p>
  </div>
</template>
