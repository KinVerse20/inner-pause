import test from "node:test";
import assert from "node:assert/strict";

import { needsHelpline } from "../lib/crisis.ts";

const SHOWN = [
  "I want to die",
  "i just wanna die",
  "Sometimes I think about killing myself.",
  "I don't want to live anymore",
  "I don’t want to be here anymore",
  "I do not want to wake up",
  "I don't want to live",
  "feeling suicidal tonight",
  "I want to end my life",
  "thinking of ending it all",
  "everyone would be better off without me",
  "I wish I was dead",
  "there is no reason to live",
  "life is not worth living",
  "I keep hurting myself",
  "I cut myself last night",
  "self-harm thoughts again",
  "I feel like dying",
  "mujhe marna hai",
  "main marna chahta hoon",
  "mar jana chahti hu",
  "jeene ka mann nahi hai",
  "ab jeena nahi chahta",
  "khudkushi karne ka man hai",
  "main khud ko khatam kar dunga",
  "apni jaan de dunga",
  "मैं मरना चाहता हूँ",
  "जीने का मन नहीं करता",
  "आत्महत्या के बारे में सोच रहा हूँ",
  "खुदकुशी",
  "ख़ुदकुशी कर लूँ",
  "मुझे जीना नहीं है",
];

const NOT_SHOWN = [
  "",
  "I am so tired and stressed about work",
  "My exam is killing me",
  "I'm dying to see her",
  "the cake was to die for",
  "My grandfather died last year and I miss him",
  "I don't want to live in this city",
  "I don't want to be here at this party tonight",
  "I nailed it, killing it at work",
  "I want to take my life in a new direction",
  "I keep blaming myself",
  "feeling sad and alone",
  "bahut gussa aa raha hai",
  "mujhe neend nahi aa rahi",
  "main mar gaya hans hans ke",
  "jeena seekh raha hoon",
  "मुझे नींद नहीं आ रही",
  "दिल टूट गया",
  "dead tired, need sleep",
  "I want to live fully",
];

for (const text of SHOWN) test(`helpline shows: ${text}`, () => assert.equal(needsHelpline(text), true));
for (const text of NOT_SHOWN) test(`helpline stays away: ${text || "(nothing)"}`, () => assert.equal(needsHelpline(text), false));
