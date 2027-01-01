const connectDevices = {
  title: "What do you want to connect?",
  phone: "A phone",
  phoneHint: "Scan, read and listen.",
  reader: "An e-reader",
  readerHint: "Download books and keep your place.",
  assistant: "An assistant or a script",
  assistantHint: "Ask about your books.",
  connected: "Connected",
  nothing: "Nothing is connected yet.",
  notUsed: "Not used yet",
  signedIn: "Signed in {{date}}",
  lastThere: "Last there {{date}}",
  onPhone: "Sign out on the phone itself.",
  getApp: "Get the app",
  scan: "Scan this",
  waitPhone: "Waiting for the phone",
  phoneDone: "Your phone is connected.",
  what: "What is it?",
  koreader: "KOReader",
  opds: "Another with OPDS",
  ereaderName: "E-reader",
  enter: "Enter this on your e-reader",
  waitReader: "Waiting for the first sync",
  readerDone: "Your e-reader is connected.",
  may: "What may it do?",
  assistantName: "Assistant",
  giveKey: "Give it this address and key",
  waitAssistant: "Waiting for its first question",
  assistantDone: "Your assistant is connected.",
  haveApp: "I have the app",
  haveIt: "I have it",
  makePassword: "Make a password",
  makeKey: "Make a key",
  later: "Later",
  done: "Done",
  noticing: "This page notices by itself.",
  newPassword: "Your new password",
  newKey: "Your new key",
  demoPassword: "Demo accounts cannot make passwords.",
  demoKey: "Demo accounts cannot make keys.",
};

export default connectDevices;

declare module "../types.ts" {
  interface Namespaces {
    "connect-devices": typeof connectDevices;
  }
}
