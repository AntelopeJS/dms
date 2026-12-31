const PLACEHOLDERS = {
  address: "{address}",
  comments: "{comments}",
  count: "{count}",
  date: "{date}",
  file: "{file}",
  number: "{number}",
  title: "{title}",
} as const;

/** The words of the file, in the exporter's language, their `{name}` placeholders left for the file to fill. */
export function customerTexts(
  t: (key: string, values: typeof PLACEHOLDERS) => string,
) {
  const text = (key: string) => t(`dms.mockup.customer.${key}`, PLACEHOLDERS);
  return {
    add_comment: text("add_comment"),
    attach_description: text("attach_description"),
    attach_mail: text("attach_mail"),
    attach_open: text("attach_open"),
    attach_title: text("attach_title"),
    close: text("close"),
    comment_label: text("comment_label"),
    comment_placeholder: text("comment_placeholder"),
    comments_one: text("comments_one"),
    comments_other: text("comments_other"),
    copied: text("copied"),
    copy: text("copy"),
    delete: text("delete"),
    diagram: text("diagram"),
    download: text("download"),
    download_again: text("download_again"),
    empty: text("empty"),
    exported_on: text("exported_on"),
    fit: text("fit"),
    hint_diagram: text("hint_diagram"),
    hint_page: text("hint_page"),
    mail_code: text("mail_code"),
    mail_hello: text("mail_hello"),
    mail_subject: text("mail_subject"),
    next_page: text("next_page"),
    no_picture: text("no_picture"),
    not_kept: text("not_kept"),
    open_page: text("open_page"),
    previous_page: text("previous_page"),
    send: text("send"),
    sent_description: text("sent_description"),
    sent_fallback: text("sent_fallback"),
    sent_title: text("sent_title"),
    states_close: text("states_close"),
    states_of: text("states_of"),
    states_one: text("states_one"),
    states_other: text("states_other"),
    zoom_in: text("zoom_in"),
    zoom_out: text("zoom_out"),
  };
}

export type CustomerTexts = ReturnType<typeof customerTexts>;
