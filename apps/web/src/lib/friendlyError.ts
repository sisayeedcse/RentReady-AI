import type { Locale } from "./i18n";

/**
 * Translates raw technical / HTTP / Supabase / Gemini / AppLink errors
 * into warm, customer-friendly Bangla or English messages.
 */
export function toFriendlyError(err: unknown, locale: Locale): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();

  // Supabase Auth & Sign-Up errors (checked BEFORE generic AI rate-limit handler)
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return locale === "bn"
      ? "এই ইমেইল দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট তৈরি করা আছে। অনুগ্রহ করে সাইন ইন করুন অথবা পাসওয়ার্ড রিসেট করুন।"
      : "An account with this email already exists. Please sign in or reset your password.";
  }

  if (
    lower.includes("over_email_send_rate_limit") ||
    lower.includes("email rate limit") ||
    lower.includes("error sending confirmation email") ||
    lower.includes("confirmation email")
  ) {
    return locale === "bn"
      ? "এই মুহূর্তে ইমেইল যাচাই সার্ভারে সাময়িক সীমা অতিক্রম করেছে। কিছুক্ষণ পর চেষ্টা করুন অথবা অ্যাডমিনকে ইমেইল কনফার্মেশন সেটিংস পরীক্ষা করতে বলুন।"
      : "Email verification sending is temporarily rate-limited. Please try again shortly or check your email confirmation settings.";
  }

  if (lower.includes("for security purposes, you can only request this after")) {
    return locale === "bn"
      ? "নিরাপত্তার জন্য অনুগ্রহ করে ১ মিনিট অপেক্ষা করে আবার চেষ্টা করুন।"
      : "For security, please wait a minute before trying again.";
  }

  if (lower.includes("signup is disabled") || lower.includes("signups not allowed")) {
    return locale === "bn"
      ? "এই মুহূর্তে নতুন অ্যাকাউন্ট নিবন্ধন বন্ধ আছে। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।"
      : "New account sign-ups are currently disabled. Please contact your administrator.";
  }

  if (
    lower.includes("unable to validate email") ||
    (lower.includes("email address") && lower.includes("invalid"))
  ) {
    return locale === "bn"
      ? "ইমেইল ঠিকানাটি সঠিক নয়। অনুগ্রহ করে একটি বৈধ ইমেইল দিন।"
      : "Please enter a valid email address.";
  }

  if (lower.includes("password should be") || lower.includes("weak_password") || lower.includes("password is too weak")) {
    return locale === "bn"
      ? "পাসওয়ার্ডটি খুব সহজ বা ছোট। কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড ব্যবহার করুন।"
      : "Password does not meet security requirements. Please use a stronger password with at least 8 characters.";
  }

  if (lower.includes("database error saving new user")) {
    return locale === "bn"
      ? "নতুন অ্যাকাউন্ট প্রোফাইল তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।"
      : "Could not initialize your account profile right now. Please try again in a moment.";
  }

  if (lower.includes("429") || lower.includes("rate-limit") || lower.includes("rate limit") || lower.includes("quota")) {
    return locale === "bn"
      ? "এই মুহূর্তে AI সার্ভারে একটু বেশি চাপ আছে। অনুগ্রহ করে ৫–১০ সেকেন্ড পরে আবার চেষ্টা করুন।"
      : "The AI assistant is momentarily busy. Please wait 5–10 seconds and try again.";
  }

  if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("network error")) {
    return locale === "bn"
      ? "সার্ভারের সাথে সংযোগ পাওয়া যাচ্ছে না। আপনার ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"
      : "Could not reach the server. Please check your internet connection and try again.";
  }

  if (lower.includes("invalid login credentials")) {
    return locale === "bn"
      ? "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।"
      : "Incorrect email or password. Please try again.";
  }

  if (lower.includes("email not confirmed")) {
    return locale === "bn"
      ? "আপনার ইমেইল এখনো যাচাই করা হয়নি। অনুগ্রহ করে আপনার ইমেইল ইনবক্স দেখুন।"
      : "Your email address is not verified yet. Please check your inbox.";
  }

  if (lower.includes("uq_tenancies_one_active_per_unit") || lower.includes("already occupied")) {
    return locale === "bn"
      ? "এই ফ্ল্যাটে ইতিমধ্যেই একজন সক্রিয় ভাড়াটিয়া আছেন।"
      : "This unit already has an active tenant assigned.";
  }

  if (lower.includes("e1303") || lower.includes("ip address") || lower.includes("relay_unreachable")) {
    return locale === "bn"
      ? "Banglalink AppLink SMS সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি। আপনি বার্তাটি কপি করে পাঠাতে পারেন।"
      : "Could not connect to the Banglalink AppLink SMS gateway right now. You can copy the text to send manually.";
  }

  if (lower.includes("e1313")) {
    return locale === "bn"
      ? "Banglalink AppLink অ্যাকাউন্ট যাচাই ব্যর্থ হয়েছে। অনুগ্রহ করে সেটিংস পরীক্ষা করুন।"
      : "Banglalink AppLink authentication failed. Please verify your app credentials.";
  }

  // Microphone & Browser Voice Recording errors
  if (
    lower.includes("notfounderror") ||
    lower.includes("requested device not found") ||
    lower.includes("no audio input") ||
    lower.includes("devicesnotfounderror")
  ) {
    return locale === "bn"
      ? "এই ডিভাইসে কোনো মাইক্রোফোন পাওয়া যায়নি। নিচে লিখে আপনার কমান্ড দিন।"
      : "No microphone was detected on this device. You can type your command below instead.";
  }

  if (
    lower.includes("notreadableerror") ||
    lower.includes("could not start audio source") ||
    lower.includes("trackstarterror")
  ) {
    return locale === "bn"
      ? "মাইক্রোফোন অন্য কোনো অ্যাপে ব্যবহৃত হচ্ছে বা চালু করা যাচ্ছে না। নিচে লিখে কমান্ড দিন।"
      : "Your microphone is busy or could not be started. Close other apps using it or type your command below.";
  }

  if (
    lower.includes("voice_unsupported") ||
    lower.includes("notsupportederror") ||
    lower.includes("mediarecorder") ||
    lower.includes("mediadevices") ||
    lower.includes("getusermedia") ||
    lower.includes("securityerror")
  ) {
    return locale === "bn"
      ? "এই ব্রাউজার বা সংযোগে ভয়েস রেকর্ডিং সমর্থিত নয় (HTTPS প্রয়োজন)। অনুগ্রহ করে নিচে লিখে কমান্ড দিন।"
      : "Voice recording is not supported in this browser or connection (requires HTTPS). Please type your command below instead.";
  }

  if (lower.includes("voice_too_short")) {
    return locale === "bn"
      ? "রেকর্ডিংটি খুব ছোট ছিল বা কোনো শব্দ শোনা যায়নি। বোতামে চাপ দিয়ে স্পষ্টভাবে বলুন।"
      : "Recording was too short or silent. Tap the mic, speak clearly for at least a second, then tap stop.";
  }

  if (lower.includes("microphone") || lower.includes("permission denied") || lower.includes("notallowederror")) {
    return locale === "bn"
      ? "মাইক্রোফোনের অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে অনুমতি দিন অথবা নিচে লিখে কমান্ড দিন।"
      : "Microphone permission was denied. Allow microphone access in your browser or type your command below.";
  }

  if (lower.includes("not configured") || lower.includes("missing")) {
    return locale === "bn"
      ? "এই সুবিধাটি এখনো সার্ভারে সেটআপ করা হয়নি।"
      : "This feature is not configured on the server yet.";
  }

  if (lower.includes("unsupported audio") || lower.includes("valid audio format")) {
    return locale === "bn"
      ? "অডিও ফাইলটি সঠিক নয়। অনুগ্রহ করে সরাসরি মাইক্রোফোন ব্যবহার করুন অথবা নিচে লিখুন।"
      : "Unsupported or invalid audio file. Please record directly with your microphone or type below.";
  }

  if (lower.includes("too many requests")) {
    return locale === "bn"
      ? "একটু বেশি অনুরোধ পাঠানো হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।"
      : "Too many requests right now. Please wait a moment and try again.";
  }

  if (lower.includes("already been reversed") || lower.includes("already finalized")) {
    return locale === "bn"
      ? "এই কাজটি ইতিমধ্যেই সম্পন্ন বা বাতিল করা হয়েছে।"
      : "This action has already been completed or cancelled.";
  }

  if (lower.includes("invalid or expired session") || lower.includes("authorization bearer")) {
    return locale === "bn"
      ? "আপনার লগইন সেশনের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে আবার সাইন ইন করুন।"
      : "Your session has expired. Please sign in again.";
  }

  if (lower.includes("cross-origin request forbidden")) {
    return locale === "bn"
      ? "নিরাপত্তা নীতির কারণে অনুরোধটি গ্রহণ করা যায়নি। অনুগ্রহ করে পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।"
      : "Request was blocked by origin security policy. Please reload the page and try again.";
  }

  if (
    lower.includes("could not analyze voice command") ||
    lower.includes("audio transcription failed")
  ) {
    return locale === "bn"
      ? "এই মুহূর্তে AI কমান্ডটি বিশ্লেষণ করতে পারেনি। অনুগ্রহ করে কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।"
      : "The AI assistant could not analyze that command right now. Please try again in a few seconds.";
  }

  if (lower.includes("already exists") || lower.includes("unique details")) {
    return locale === "bn"
      ? "এই তথ্যটি ইতিমধ্যেই সংরক্ষিত আছে।"
      : "A record with these details already exists.";
  }

  if (lower.includes("invalid bangladesh mobile")) {
    return locale === "bn"
      ? "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 019XXXXXXXX)।"
      : "Please enter a valid Bangladesh mobile number (e.g. 019XXXXXXXX).";
  }

  if (lower.includes("empty transcript") || lower.includes("audio file")) {
    return locale === "bn"
      ? "কোনো কথা শোনা যায়নি। অনুগ্রহ করে মাইক্রোফোনের কাছে পরিষ্কারভাবে আবার বলুন।"
      : "No speech was detected. Please speak clearly and try again.";
  }

  return locale === "bn"
    ? "দুঃখিত, কাজটি সম্পন্ন করা যায়নি। অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।"
    : "Sorry, something went wrong. Please try again in a moment.";
}
