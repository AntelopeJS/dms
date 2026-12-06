<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import ShowcaseDemo from "../showcase/ShowcaseDemo.vue";
import ShowcaseSection from "../showcase/ShowcaseSection.vue";

type Plan = "starter" | "pro" | "enterprise";
const PLANS: { value: Plan; label: string; price: string }[] = [
  { value: "starter", label: "Starter", price: "€0 / month" },
  { value: "pro", label: "Pro", price: "€49 / month" },
  { value: "enterprise", label: "Enterprise", price: "Custom" },
];
const plan = ref<Plan>("pro");

const SEGMENTED_SIZES = ["xs", "sm", "md", "lg", "xl"] as const;
const SEGMENTED_ITEMS = SEGMENTED_SIZES.map((label) => ({
  label,
  value: label,
}));
const view = ref("list");
const VIEW_ITEMS = [
  { label: "List", value: "list", icon: "i-ph-list-bullets" },
  { label: "Board", value: "board", icon: "i-ph-kanban" },
  { label: "Calendar", value: "calendar", icon: "i-ph-calendar-blank" },
];
const period = ref("30d");
const PERIOD_ITEMS = [
  { label: "7D", value: "7d" },
  { label: "30D", value: "30d" },
  { label: "90D", value: "90d" },
  { label: "1Y", value: "1y" },
];
const inbox = ref("all");
const INBOX_ITEMS = [
  { label: "All", value: "all", count: 24 },
  { label: "Unread", value: "unread", count: 3 },
  { label: "Archived", value: "archived", count: 112, disabled: true },
];
const size = ref<string | number>("sm");
const layout = ref<string | number>("comfortable");
const LAYOUTS = [
  {
    value: "comfortable",
    label: "Comfortable",
    hint: "Roomy rows with a preview.",
    icon: "i-ph-rows",
  },
  {
    value: "compact",
    label: "Compact",
    hint: "Denser rows for long lists.",
    icon: "i-ph-list-dashes",
  },
];
const layoutActions = ref<string[]>([]);
const recordOpened = ref(false);

const digest = ref(true);
const digestState = ref<"idle" | "saving" | "saved">("idle");
async function toggleDigest(value: boolean) {
  digest.value = value;
  digestState.value = "saving";
  await new Promise((resolve) => setTimeout(resolve, 900));
  digestState.value = "saved";
  setTimeout(() => (digestState.value = "idle"), 1800);
}

const saved = reactive({ name: "Acme", locale: "en-GB" });
const workspaceName = ref(saved.name);
const workspaceLocale = ref(saved.locale);
const saving = ref(false);
const changes = computed(() => [
  ...(workspaceName.value !== saved.name ? ["Workspace name"] : []),
  ...(workspaceLocale.value !== saved.locale ? ["Language"] : []),
]);
function discard() {
  workspaceName.value = saved.name;
  workspaceLocale.value = saved.locale;
}
async function save() {
  saving.value = true;
  await new Promise((resolve) => setTimeout(resolve, 1200));
  saved.name = workspaceName.value;
  saved.locale = workspaceLocale.value;
  saving.value = false;
}
const LOCALES = [
  { label: "English (UK)", value: "en-GB" },
  { label: "Français", value: "fr-FR" },
];
</script>

<template>
  <div class="grid gap-16 pb-10">
    <ShowcaseSection
      id="card"
      title="DmsCardPanel"
      description="The card frame around primary components: plain, with an eyebrow head (title, count, actions) and a muted footer, interactive, selected, elevated."
      :columns="3"
    >
      <ShowcaseDemo label="default (padded)">
        <DmsCardPanel>
          <p class="text-muted text-md">
            A plain card: the body is padded, no head or footer.
          </p>
        </DmsCardPanel>
      </ShowcaseDemo>
      <ShowcaseDemo label="title · count · #actions · #footer">
        <DmsCardPanel title="Recent invoices" :count="12">
          <template #actions>
            <UButton
              icon="i-ph-arrows-clockwise"
              color="neutral"
              variant="ghost"
              size="xs"
              aria-label="Refresh"
            />
            <UButton
              label="View all"
              color="neutral"
              variant="ghost"
              size="xs"
            />
          </template>
          <p class="text-muted text-md">The body under the 48px head.</p>
          <template #footer>
            <span class="text-muted text-xs">Synced 2 min ago</span>
          </template>
        </DmsCardPanel>
      </ShowcaseDemo>
      <ShowcaseDemo label="variant='elevated' · :padded='false'">
        <DmsCardPanel variant="elevated" :padded="false">
          <div class="text-muted p-3 text-md">
            Elevated: stronger shadow for full-page surfaces (auth box, error
            panel). Unpadded body.
          </div>
        </DmsCardPanel>
      </ShowcaseDemo>
      <ShowcaseDemo
        label="interactive · selected (card picker, click one)"
        wide
      >
        <div class="grid gap-3 md:grid-cols-3">
          <DmsCardPanel
            v-for="item in PLANS"
            :key="item.value"
            as="button"
            type="button"
            interactive
            :selected="plan === item.value"
            class="text-start"
            @click="plan = item.value"
          >
            <span class="text-highlighted block text-sm font-semibold">
              {{ item.label }}
            </span>
            <span class="text-muted font-mono text-xs">{{ item.price }}</span>
          </DmsCardPanel>
        </div>
      </ShowcaseDemo>
    </ShowcaseSection>

    <ShowcaseSection
      id="nav-card"
      title="DmsNavCard"
      description="Navigation tile: icon well, title, description, optionally closed by the target's live state or a mono readout; the arrow slides in on hover."
      :columns="3"
    >
      <ShowcaseDemo label="to · icon · title · description">
        <DmsNavCard
          to="/foundations/foundations-labels"
          icon="i-ph-user-circle"
          title="Profile"
          description="Your name, photo, language and theme."
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="state · stateTone='warning' · iconTone">
        <DmsNavCard
          to="#nav-card"
          icon="i-ph-bell"
          icon-tone="warning"
          title="Notifications"
          description="What reaches you, and where."
          state="3 unread"
          state-tone="warning"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="state · stateTone='success'">
        <DmsNavCard
          to="#nav-card"
          icon="i-ph-shield-check"
          icon-tone="success"
          title="Security"
          description="Password, two-factor and sessions."
          state="2FA on · 3 sessions"
          state-tone="success"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="tag='SAAS' · readout (module tile)">
        <DmsNavCard
          to="#nav-card"
          icon="i-ph-invoice"
          title="Billing"
          tag="SaaS"
          description="Plans, invoices and payment methods."
          :readout="['v2.4.1 · up to date', '12 invoices this month']"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="iconTone='muted' · stateTone='error'">
        <DmsNavCard
          to="#nav-card"
          icon="i-ph-plugs"
          icon-tone="muted"
          title="Integrations"
          description="Webhooks, API keys and connected apps."
          state="1 webhook failing"
          state-tone="error"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="to='https://…' (external, new tab)">
        <DmsNavCard
          to="https://antelopejs.com"
          icon="i-ph-book-open"
          icon-tone="info"
          title="Documentation"
          description="Guides and API reference on antelopejs.com."
        />
      </ShowcaseDemo>
    </ShowcaseSection>

    <ShowcaseSection
      id="segmented"
      title="DmsSegmentedControl"
      description="Single-select toggle: a recessed track with the active segment raised. Arrow keys, Home and End move between segments, skipping disabled ones."
    >
      <ShowcaseDemo label="variant='default' · icon">
        <DmsSegmentedControl
          v-model="view"
          :items="VIEW_ITEMS"
          aria-label="View"
          class="justify-self-start"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="variant='mono' (period selectors)">
        <DmsSegmentedControl
          v-model="period"
          :items="PERIOD_ITEMS"
          variant="mono"
          aria-label="Period"
          class="justify-self-start"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="count · item disabled">
        <DmsSegmentedControl
          v-model="inbox"
          :items="INBOX_ITEMS"
          aria-label="Inbox filter"
          class="justify-self-start"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="disabled (whole control) · block (full width)">
        <div class="grid gap-3">
          <DmsSegmentedControl
            v-model="period"
            :items="PERIOD_ITEMS"
            variant="mono"
            disabled
            aria-label="Period (disabled)"
            class="justify-self-start"
          />
          <DmsSegmentedControl
            v-model="view"
            :items="VIEW_ITEMS"
            block
            aria-label="View (block)"
          />
        </div>
      </ShowcaseDemo>
      <ShowcaseDemo
        label="size='xs' (24px) · 'sm' · 'md' · 'lg' · 'xl' (40px)"
        wide
      >
        <div class="flex flex-wrap items-center gap-4">
          <DmsSegmentedControl
            v-for="segmentSize in SEGMENTED_SIZES"
            :key="segmentSize"
            v-model="size"
            :size="segmentSize"
            :items="SEGMENTED_ITEMS"
            :aria-label="`Size ${segmentSize}`"
          />
        </div>
      </ShowcaseDemo>
    </ShowcaseSection>

    <ShowcaseSection
      id="radio-row"
      title="DmsRadioRow"
      description="A row picked as a radio: a click on its text or frame picks it, while a button or link in its media or leading slot takes its own click."
    >
      <ShowcaseDemo label="#media · #leading with buttons" wide>
        <div class="grid gap-3">
          <div
            role="radiogroup"
            aria-label="Row layout"
            class="grid grid-cols-2 gap-3"
          >
            <DmsRadioRow
              v-for="item in LAYOUTS"
              :key="item.value"
              v-model="layout"
              name="row-layout"
              :value="item.value"
            >
              <template #media>
                <UButton
                  :label="`Preview ${item.label}`"
                  color="neutral"
                  variant="outline"
                  size="xs"
                  @click="layoutActions.push(`Preview ${item.label}`)"
                />
              </template>
              <template #leading>
                <UButton
                  :icon="item.icon"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :aria-label="`About ${item.label}`"
                  @click="layoutActions.push(`About ${item.label}`)"
                />
              </template>
              <template #label>{{ item.label }}</template>
              <template #description>{{ item.hint }}</template>
            </DmsRadioRow>
          </div>
          <p class="text-muted text-xs" aria-live="polite">
            Clicked: {{ layoutActions.join(", ") || "none" }}
          </p>
        </div>
      </ShowcaseDemo>
    </ShowcaseSection>

    <ShowcaseSection
      id="settings-rows"
      title="DmsFieldRow · DmsSaveStatus · DmsInstantSaveBadge · DmsSaveBar"
      description="Settings rows inside a card (inline, form and stack layouts), the instant-save feedback of a row, the header pill of instant-save pages, and the sticky bar that shows while a form is dirty."
      :columns="1"
    >
      <ShowcaseDemo
        label="DmsFieldRow layout='inline' · #label-extra → DmsSaveStatus (toggle the switch)"
      >
        <div class="dms-card overflow-hidden">
          <DmsFieldRow
            label="Weekly digest"
            description="A summary of activity every Monday at 08:00."
          >
            <template #label-extra>
              <DmsSaveStatus :state="digestState" />
            </template>
            <USwitch
              :model-value="digest"
              aria-label="Weekly digest"
              @update:model-value="toggleDigest"
            />
          </DmsFieldRow>
          <DmsFieldRow
            label="Export format"
            description="Used by every table export."
          >
            <USelect
              :model-value="'csv'"
              :items="['csv', 'xlsx', 'json']"
              class="w-32"
            />
          </DmsFieldRow>
          <DmsFieldRow
            label="Single sign-on"
            description="Available on the Enterprise plan."
            disabled
          >
            <UButton
              label="Configure"
              color="neutral"
              variant="outline"
              size="sm"
              disabled
            />
          </DmsFieldRow>
        </div>
      </ShowcaseDemo>
      <ShowcaseDemo
        label="DmsFieldRow layout='form' · required · layout='stack' — DmsSaveBar dirty · changes · saving (edit a field)"
      >
        <div class="dms-card overflow-clip">
          <DmsFieldRow
            layout="form"
            label="Workspace name"
            description="Shown in the sidebar and in emails."
            required
          >
            <UInput v-model="workspaceName" />
          </DmsFieldRow>
          <DmsFieldRow
            layout="form"
            label="Language"
            description="Default language for new members."
          >
            <USelect v-model="workspaceLocale" :items="LOCALES" />
          </DmsFieldRow>
          <DmsFieldRow
            layout="stack"
            label="Welcome message"
            description="Stack layout: the label sits above the control."
          >
            <UTextarea
              :rows="2"
              placeholder="Welcome to Acme! Start with the Orders module."
            />
          </DmsFieldRow>
          <div class="px-4 pb-4">
            <DmsSaveBar
              :dirty="changes.length > 0"
              :changes="changes"
              :saving="saving"
              @discard="discard"
              @save="save"
            />
            <p v-if="changes.length === 0" class="text-dimmed text-xs">
              Edit the name or the language to show the save bar.
            </p>
          </div>
        </div>
      </ShowcaseDemo>
      <ShowcaseDemo label="DmsSaveStatus state='idle' · 'saving' · 'saved'">
        <div class="flex flex-wrap items-center gap-6">
          <span class="text-muted flex items-center gap-2 text-xs">
            idle <DmsSaveStatus state="idle" />
          </span>
          <span class="text-muted flex items-center gap-2 text-xs">
            saving <DmsSaveStatus state="saving" />
          </span>
          <span class="text-muted flex items-center gap-2 text-xs">
            saved <DmsSaveStatus state="saved" />
          </span>
        </div>
      </ShowcaseDemo>
      <ShowcaseDemo
        label="DmsInstantSaveBadge — the page-header pill of every instant-save page (useInstantSaveHeader), never next to a save bar · state='idle' · 'saving' · 'saved' · live: follows the Weekly digest switch"
      >
        <div class="flex flex-wrap items-center gap-6">
          <DmsInstantSaveBadge />
          <DmsInstantSaveBadge state="saving" />
          <DmsInstantSaveBadge state="saved" />
          <span class="text-muted flex items-center gap-2 text-xs">
            live <DmsInstantSaveBadge :state="digestState" />
          </span>
        </div>
      </ShowcaseDemo>
    </ShowcaseSection>

    <ShowcaseSection
      id="record-card"
      title="DmsRecordCard"
      description="A record in a grid of cards (a skill, a plan, a feature): icon well and mono identity, a badge, a short description, then tags, a mono note and actions on a ruled footer."
      :columns="3"
    >
      <ShowcaseDemo label="icon · subtitle · badge · tags · meta · actions">
        <DmsRecordCard
          icon="i-ph-robot"
          title="invoice-reminder"
          subtitle="@acme/skills"
          :badge="{ label: 'Beta', tone: 'warning' }"
          description="Sends a reminder three days before an invoice is due."
          :tags="['billing', 'email']"
          meta="31 uses"
          :actions="[
            {
              label: 'Edit',
              icon: 'i-ph-pencil-simple',
              color: 'neutral',
              variant: 'ghost',
              size: 'xs',
            },
          ]"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="tone='success' · interactive @open · selected">
        <DmsRecordCard
          icon="i-ph-check-circle"
          tone="success"
          title="pro-plan"
          subtitle="€49 / month"
          description="Click the card: it emits open."
          :selected="recordOpened"
          interactive
          @open="recordOpened = !recordOpened"
        />
      </ShowcaseDemo>
      <ShowcaseDemo label="muted · #aside · #default · #actions">
        <DmsRecordCard
          icon="i-ph-archive"
          tone="neutral"
          title="legacy-import"
          subtitle="@acme/importers"
          description="Set aside: drawn dimmed."
          muted
        >
          <template #aside>
            <USwitch :model-value="false" size="sm" aria-label="Enabled" />
          </template>
          <DmsMeterBar :value="2" :max="10" label="Runs this month" />
          <template #actions>
            <UButton
              label="Restore"
              color="neutral"
              variant="outline"
              size="xs"
            />
          </template>
        </DmsRecordCard>
      </ShowcaseDemo>
    </ShowcaseSection>

    <ShowcaseSection
      id="section"
      title="DmsSectionPanel"
      description="A titled group of a settings page: a card by default, a danger zone with a red-tinted frame, or bare (card false). Its badge slot follows the title, its trail slot ends the head, its footer slot closes the card."
      :columns="2"
    >
      <ShowcaseDemo label="title · description · #badge · #trail · #footer">
        <DmsSectionPanel
          title="Notifications"
          description="What we send, and where."
        >
          <template #badge>
            <DmsStatusPill tone="info" label="3 channels" size="sm" />
          </template>
          <template #trail>
            <UButton label="Test" color="neutral" variant="ghost" size="xs" />
          </template>
          <DmsFieldRow
            label="Weekly digest"
            description="Every Monday at 08:00."
          >
            <USwitch :model-value="true" aria-label="Weekly digest" />
          </DmsFieldRow>
          <template #footer>
            <span class="text-muted text-xs"
              >Changes save instantly.</span
            >
          </template>
        </DmsSectionPanel>
      </ShowcaseDemo>
      <ShowcaseDemo label="danger · :card='false'">
        <DmsSectionPanel
          title="Danger zone"
          description="Deleting the workspace removes every record."
          danger
        >
          <DmsFieldRow
            label="Delete the workspace"
            description="It cannot be undone."
          >
            <UButton label="Delete" color="error" variant="outline" size="sm" />
          </DmsFieldRow>
        </DmsSectionPanel>
        <DmsSectionPanel
          title="Bare section"
          description="card=false: the title and the content, no frame."
          :card="false"
        >
          <p class="text-muted text-md">Content without a card.</p>
        </DmsSectionPanel>
      </ShowcaseDemo>
    </ShowcaseSection>
  </div>
</template>
