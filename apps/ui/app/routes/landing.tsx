// SPDX-License-Identifier: Apache-2.0
import { Link } from "react-router";

import type { Route } from "./+types/landing";

import { ExampleAnswer } from "~/components/landing/example-answer";
import { Button } from "~/components/ui/button";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Nexus: ask several AI models one question" },
    {
      name: "description",
      content:
        "Nexus sends your question to the AI models you choose, lets them check each other's answers, and gives you one final answer.",
    },
  ];
}

const STEPS = [
  {
    title: "Ask your question",
    body: "Pick the models to ask. Each one can take a role, such as Contrarian or Empiricist. There are 14 roles, or you can write your own.",
  },
  {
    title: "The models check each other",
    body: "Each model answers alone first. Then it reads the other answers and can change its mind.",
  },
  {
    title: "Read one final answer",
    body: "You get a recommendation, what the models agree on, and where they disagree.",
  },
];

const FEATURES = [
  {
    title: "Use your own documents",
    body: "Upload files to a knowledge base. Models can quote them in their answers.",
  },
  {
    title: "Turn an answer into work",
    body: "Give it to an AI team. The team plans tasks, keeps to a budget you set, and asks you before anything risky.",
  },
  {
    title: "Repeat a job",
    body: "Build a workflow once, then run it on a schedule.",
  },
  {
    title: "See what you spend",
    body: "Nexus shows the cost of each model call. You pay your model providers directly, and Nexus adds nothing.",
  },
];

export default function Landing() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <section className="max-w-2xl py-16 sm:py-24">
        <h1 className="text-4xl leading-tight font-semibold sm:text-5xl">
          Ask several AI models one question
        </h1>
        <p className="mt-5 text-lg text-muted-foreground">
          Nexus sends your question to the models you choose, lets them check each other’s answers,
          and gives you one final answer. It also tells you where they disagree.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to="/register">Create a free account</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href="#example">See an example</a>
          </Button>
        </div>
        <p className="mt-5 text-sm text-muted-foreground">
          You need an API key from a model provider. Groq, Gemini and Mistral have free ones.
        </p>
      </section>

      <section id="example" className="scroll-mt-16 border-t py-14">
        <h2 className="text-2xl font-semibold">An example answer</h2>
        <p className="mt-2 mb-6 text-muted-foreground">
          We wrote these to show the layout. Your answers come from the models you choose.
        </p>
        <ExampleAnswer />
      </section>

      <section id="how" className="scroll-mt-16 border-t py-14">
        <h2 className="text-2xl font-semibold">How it works</h2>
        <ol className="mt-6 grid gap-8 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <h3 className="font-semibold">
                {i + 1}. {s.title}
              </h3>
              <p className="mt-1.5 text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="features" className="scroll-mt-16 border-t py-14">
        <h2 className="text-2xl font-semibold">What else you can do</h2>
        <dl className="mt-6 grid gap-x-12 gap-y-7 md:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title}>
              <dt className="font-semibold">{f.title}</dt>
              <dd className="mt-1.5 text-muted-foreground">{f.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="desktop" className="scroll-mt-16 border-t py-14">
        <h2 className="text-2xl font-semibold">Run it on your own computer</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          The desktop app has its own database and account, and keeps both on your computer. Use it
          with Ollama or LM Studio and your questions never leave the machine. If you choose a
          hosted model, your question goes to that provider.
        </p>
      </section>

      <section className="border-t py-14">
        <h2 className="text-2xl font-semibold">Try it with your own question</h2>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to="/register">Create a free account</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
