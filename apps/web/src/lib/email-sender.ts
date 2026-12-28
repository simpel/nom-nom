/** Where people reach us: the privacy and support pages, and replies to our emails. */
export const CONTACT_EMAIL = "app@nomnom.casa";

/**
 * The sender of every email the app sends. mail.nomnom.casa is for
 * sending only, so replies go to the contact address.
 */
export const emailSender = () => ({
  from: process.env.EMAIL_FROM || "Nom Nom <notifications@mail.nomnom.casa>",
  replyTo: CONTACT_EMAIL,
});
