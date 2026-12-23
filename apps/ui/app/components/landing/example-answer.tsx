// SPDX-License-Identifier: Apache-2.0
import { useState } from "react";

import { Button } from "~/components/ui/button";

interface Example {
  label: string;
  question: string;
  answer: string;
  disagreement: string;
  models: { name: string; role: string; text: string }[];
}

const EXAMPLES: Example[] = [
  {
    label: "Kubernetes?",
    question: "Should our five-person startup adopt Kubernetes?",
    answer:
      "Not yet. Use a managed platform, and write down now what would make you move: for example, more than ten services.",
    disagreement: "Groq thinks waiting costs more, because you may have to migrate later.",
    models: [
      {
        name: "Groq",
        role: "Contrarian",
        text: "Managed clusters are cheap now, and starting there saves a later migration.",
      },
      {
        name: "Gemini",
        role: "Empiricist",
        text: "Small teams lose real hours to cluster upkeep. Wait until load demands it.",
      },
      {
        name: "Mistral",
        role: "Pragmatist",
        text: "Ship on a managed platform. Look again when you run more than a few services.",
      },
    ],
  },
  {
    label: "Rewrite in Rust?",
    question: "Should we rewrite the billing service in Rust?",
    answer: "No. Measure it and add tests first. Rewrite only if a limit you measured forces it.",
    disagreement: "Claude would try it, because the service is small and easy to swap back.",
    models: [
      {
        name: "Claude",
        role: "Architect",
        text: "The service is small and has a clean boundary, so a rewrite can be contained.",
      },
      {
        name: "Gemini",
        role: "Empiricist",
        text: "Nothing shows the current service is slow. Measure before you rewrite.",
      },
      {
        name: "Mistral",
        role: "Historian",
        text: "Payment code that works is rarely worth touching. Cover it with tests.",
      },
    ],
  },
  {
    label: "Hire a designer?",
    question: "Should we hire a designer before we have paying customers?",
    answer: "Hire a contractor for a month. Wait with a full-time hire until people pay.",
    disagreement: "Mistral would spend nothing yet and use a ready-made component kit.",
    models: [
      {
        name: "GPT",
        role: "Futurist",
        text: "Early design sets the standard for everything you build later.",
      },
      {
        name: "Groq",
        role: "Pragmatist",
        text: "A one-month contract gets you most of the value without a salary.",
      },
      {
        name: "Mistral",
        role: "Minimalist",
        text: "Time spent on polish now is time not spent learning what people want.",
      },
    ],
  },
];

/** A written example of an answer, so a visitor sees the result before signing up. */
export function ExampleAnswer() {
  const [index, setIndex] = useState(0);
  const example = EXAMPLES[index]!;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Example question">
        {EXAMPLES.map((e, i) => (
          <Button
            key={e.label}
            size="sm"
            variant="outline"
            className="aria-pressed:border-primary aria-pressed:bg-accent"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            {e.label}
          </Button>
        ))}
      </div>
      <div className="mt-6" aria-live="polite">
        <h3 className="text-xl font-semibold">{example.question}</h3>
        <dl className="mt-5 grid gap-x-8 gap-y-2 sm:grid-cols-[11rem_1fr] sm:gap-y-6">
          <dt className="font-semibold">Final answer</dt>
          <dd className="mb-4 text-lg sm:mb-0">{example.answer}</dd>
          <dt className="font-semibold">Where they disagree</dt>
          <dd className="mb-4 sm:mb-0">{example.disagreement}</dd>
          <dt className="font-semibold">Each model’s answer</dt>
          <dd>
            <ul className="divide-y border-y">
              {example.models.map((m) => (
                <li key={m.name} className="grid gap-x-4 py-3 sm:grid-cols-[8rem_1fr]">
                  <span>
                    <span className="font-medium">{m.name}</span>{" "}
                    <span className="text-sm text-muted-foreground sm:block">{m.role}</span>
                  </span>
                  <span className="text-muted-foreground">{m.text}</span>
                </li>
              ))}
            </ul>
          </dd>
        </dl>
      </div>
    </div>
  );
}
