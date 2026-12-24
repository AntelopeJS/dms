import { defineComponent, h, onMounted, ref, type SetupContext } from "vue";
import { downloadFile } from "../../../../../dms-core/app/utils/downloadFile";
import { detach } from "../../composables/detach";
import { type CustomerFileData, fillText } from "../customerFile";
import type { CustomerMail } from "../customerMail";
import { button, buttonLink } from "./controls";

/** Saves the mail as the text file the Studio reads back. */
export function saveMail({ text, fileName }: CustomerMail): void {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  downloadFile(url, fileName);
  URL.revokeObjectURL(url);
}

interface SendDialogProps {
  file: CustomerFileData;
  mail: CustomerMail;
}

interface SendDialogEvents {
  close: () => void;
}

/**
 * What to do once the comments are sent. A mail written in full is open in
 * the mail client, and its text is here to copy for a machine with none: a
 * browser that refuses a file its clipboard copies the selection. One too
 * long for a link was saved as a file, to attach to a mail opened from here.
 */
export const CustomerSendDialog = defineComponent(
  (props: SendDialogProps, { emit }: SetupContext<SendDialogEvents>) => {
    const dialog = ref<HTMLDialogElement>();
    const message = ref<HTMLTextAreaElement>();
    const isCopied = ref(false);
    onMounted(() => {
      message.value?.setSelectionRange(0, 0);
      dialog.value?.showModal();
      dialog.value?.focus();
    });

    async function copy(): Promise<void> {
      try {
        await navigator.clipboard.writeText(props.mail.text);
        isCopied.value = true;
      } catch {
        message.value?.select();
        isCopied.value = document.execCommand("copy");
      }
    }

    return () => {
      const { file, mail } = props;
      const { texts } = file;
      const words = { address: file.replyTo, file: mail.fileName };
      const isWhole = mail.href !== undefined;
      const save = button({
        label: isWhole ? texts.download : texts.download_again,
        icon: "download",
        look: "outline",
        onClick: () => saveMail(mail),
      });
      return h(
        "dialog",
        {
          ref: dialog,
          class: "cf-dialog",
          tabindex: -1,
          "aria-labelledby": "cf-dialog-title",
          onClose: () => emit("close"),
        },
        [
          h(
            "h2",
            { id: "cf-dialog-title" },
            isWhole ? texts.sent_title : texts.attach_title,
          ),
          h(
            "p",
            fillText(
              isWhole ? texts.sent_description : texts.attach_description,
              words,
            ),
          ),
          isWhole && [
            h("p", fillText(texts.sent_fallback, words)),
            h("textarea", {
              ref: message,
              class: "cf-field cf-mail",
              rows: 8,
              readonly: true,
              value: mail.text,
              "aria-label": texts.sent_title,
            }),
          ],
          h("div", { class: "cf-dialog-actions" }, [
            save,
            isWhole
              ? button({
                  label: isCopied.value ? texts.copied : texts.copy,
                  icon: "copy",
                  look: "outline",
                  onClick: () => detach(copy()),
                })
              : buttonLink({
                  label: texts.attach_open,
                  href: mail.attachHref,
                  look: "main",
                  icon: "send",
                }),
            button({
              label: texts.close,
              onClick: () => dialog.value?.close(),
            }),
          ]),
        ],
      );
    };
  },
  {
    name: "CustomerSendDialog",
    props: {
      file: { type: Object, required: true },
      mail: { type: Object, required: true },
    },
    emits: ["close"],
  },
);
