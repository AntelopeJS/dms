<script setup lang="ts">
import { computed } from "vue";
import type { StagingConnect } from "../../composables/block-preview/useStagingConnect";

/**
 * Connects the Studio to a staging, in two screens: the form, which takes
 * the address of the staging's API and keeps or makes the secret, and the
 * staging's screen, which says what to set there, copies the secret, follows
 * the project's restart and tests the connection. The secret never shows.
 */
const props = defineProps<{ connecting: StagingConnect }>();

const { t } = useI18n();
const {
  isOpen,
  screen,
  status,
  address,
  newSecret,
  isSaving,
  problem,
  test,
  restart,
  save,
  change,
  testConnection,
  copySecret,
  isSecretCopied,
} = props.connecting;

const FORM_ID = "dms-mockup-staging-connect";
const KEY = "dms.mockup.staging_connect";

const secret = computed(() => status.value?.secret ?? "none");
/** Whether the form changes a staging already written, rather than connects a first one. */
const isChanging = computed(() => status.value?.address !== undefined);
const writesSecret = computed(() => secret.value === "none" || newSecret.value);
const envRisk = computed(() =>
  writesSecret.value ? status.value?.envRisk : undefined,
);
const title = computed(() => {
  if (screen.value === "staging") return t(`${KEY}.staging_title`);
  return t(isChanging.value ? `${KEY}.title_change` : `${KEY}.title`);
});
const description = computed(() =>
  screen.value === "staging"
    ? (status.value?.address ?? "")
    : t(`${KEY}.description`),
);
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :content="{ 'data-dms-chrome': '' }"
    :title="title"
    :description="description"
  >
    <template #body>
      <form
        v-if="screen === 'form'"
        :id="FORM_ID"
        class="flex flex-col gap-4"
        data-dms-mockup-staging-connect-form
        @submit.prevent="save"
      >
        <UFormField
          :label="t(`${KEY}.address`)"
          :help="t(`${KEY}.address_hint`)"
        >
          <UInput
            v-model="address"
            type="url"
            inputmode="url"
            autocomplete="off"
            placeholder="https://api.staging.example.com"
            class="w-full"
            autofocus
            data-dms-mockup-staging-connect-address
          />
        </UFormField>
        <div
          v-if="secret !== 'none' || !envRisk"
          class="flex flex-col gap-2 text-sm"
        >
          <p class="text-default" data-dms-mockup-staging-connect-secret>
            {{
              t(
                secret === "none"
                  ? `${KEY}.secret_new`
                  : secret === "short"
                    ? `${KEY}.secret_short`
                    : `${KEY}.secret_set`,
              )
            }}
          </p>
          <UCheckbox
            v-if="secret !== 'none'"
            v-model="newSecret"
            :label="t(`${KEY}.secret_renew`)"
            :description="t(`${KEY}.secret_renew_hint`)"
            data-dms-mockup-staging-connect-renew
          />
        </div>
        <UAlert
          v-if="envRisk"
          color="warning"
          variant="subtle"
          icon="i-ph-warning"
          :title="t(`${KEY}.env_${envRisk}`)"
          data-dms-mockup-staging-connect-env
        />
        <UAlert
          v-if="problem"
          color="error"
          variant="subtle"
          icon="i-ph-x-circle"
          :title="problem"
          role="alert"
          data-dms-mockup-staging-connect-problem
        />
      </form>
      <div
        v-else
        class="flex flex-col gap-4 text-sm"
        data-dms-mockup-staging-connect-staging
      >
        <p
          v-if="restart === 'restarting'"
          class="text-default flex items-center gap-2"
          role="status"
          data-dms-mockup-staging-connect-restart="restarting"
        >
          <UIcon
            name="i-ph-circle-notch"
            class="size-4 animate-spin motion-reduce:animate-none"
          />
          {{ t(`${KEY}.restarting`) }}
        </p>
        <UAlert
          v-else-if="restart === 'restart'"
          color="warning"
          variant="subtle"
          icon="i-ph-arrow-clockwise"
          :title="t(`${KEY}.restart`)"
          data-dms-mockup-staging-connect-restart="restart"
        />
        <UAlert
          v-if="status && !status.isDrawing && restart === undefined"
          color="warning"
          variant="subtle"
          icon="i-ph-image"
          :title="t(`${KEY}.drawing_off`)"
          data-dms-mockup-staging-connect-drawing
        />
        <div class="flex flex-col gap-2">
          <p class="text-default font-medium">{{ t(`${KEY}.steps`) }}</p>
          <ol
            class="text-default flex list-decimal flex-col gap-2 ps-5"
            data-dms-mockup-staging-connect-steps
          >
            <li>{{ t(`${KEY}.step_staging`) }}</li>
            <li>
              <div class="flex flex-col items-start gap-2">
                <span>{{ t(`${KEY}.step_secret`) }}</span>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  :icon="isSecretCopied() ? 'i-ph-check' : 'i-ph-copy'"
                  data-dms-mockup-staging-connect-copy
                  @click="copySecret"
                >
                  {{
                    isSecretCopied()
                      ? t(`${KEY}.secret_copied`)
                      : t(`${KEY}.copy_secret`)
                  }}
                </UButton>
              </div>
            </li>
            <li>{{ t(`${KEY}.step_deploy`) }}</li>
          </ol>
        </div>
        <p
          v-if="test?.kind === 'running'"
          class="text-muted flex items-center gap-2"
          role="status"
          data-dms-mockup-staging-connect-test="running"
        >
          <UIcon
            name="i-ph-circle-notch"
            class="size-4 animate-spin motion-reduce:animate-none"
          />
          {{ t(`${KEY}.testing`) }}
        </p>
        <UAlert
          v-else-if="test?.kind === 'connected'"
          color="success"
          variant="subtle"
          icon="i-ph-check-circle"
          :title="t(`${KEY}.connected`)"
          role="status"
          data-dms-mockup-staging-connect-test="connected"
        />
        <UAlert
          v-else-if="test?.kind === 'failed'"
          color="error"
          variant="subtle"
          icon="i-ph-x-circle"
          :title="test.reason"
          role="alert"
          data-dms-mockup-staging-connect-test="failed"
        />
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-2">
        <UButton
          v-if="screen === 'staging'"
          color="neutral"
          variant="ghost"
          class="me-auto"
          data-dms-mockup-staging-connect-change
          @click="change"
        >
          {{ t(`${KEY}.change_button`) }}
        </UButton>
        <UButton color="neutral" variant="ghost" @click="isOpen = false">
          {{ t("dms.mockup.close") }}
        </UButton>
        <UButton
          v-if="screen === 'form'"
          type="submit"
          :form="FORM_ID"
          :loading="isSaving"
          :disabled="
            !address.trim() ||
            (secret === 'short' && !newSecret) ||
            envRisk !== undefined
          "
          data-dms-mockup-staging-connect-save
        >
          {{ isChanging ? t(`${KEY}.save`) : t(`${KEY}.connect`) }}
        </UButton>
        <UButton
          v-else
          :disabled="restart !== undefined || test?.kind === 'running'"
          data-dms-mockup-staging-connect-test-run
          @click="testConnection"
        >
          {{ t(`${KEY}.test`) }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
