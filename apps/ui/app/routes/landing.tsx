// SPDX-License-Identifier: Apache-2.0
import { Link } from "react-router";

import type { Route } from "./+types/landing";

import { ExampleAnswer } from "~/components/landing/example-answer";
import { SceneCanvas } from "~/components/landing/scene-canvas";
import { Button } from "~/components/ui/button";
import { useTheme } from "~/context/ThemeContext";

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

/** Told one at a time beside the 3D scene, which acts out each step. */
const STEPS = [
  {
    scene: "seat",
    title: "Pick the models to ask",
    body: "Each one can take a role, such as Contrarian or Empiricist. There are 14 roles, or you can write your own.",
  },
  {
    scene: "argue",
    title: "The models check each other",
    body: "Each model answers alone first. Then it reads the other answers and can change its mind.",
  },
  {
    scene: "synthesis",
    title: "Read one final answer",
    body: "You get a recommendation, what the models agree on, and where they disagree.",
  },
  {
    scene: "work",
    title: "Turn the answer into work",
    body: "Give it to an AI team. The team plans tasks, keeps to a budget you set, and asks you before anything risky.",
  },
];

const FEATURES = [
  {
    title: "Use your own documents",
    body: "Upload files to a knowledge base. Models can quote them in their answers.",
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

const WRAP = "mx-auto w-full max-w-5xl px-4 sm:px-6";

export default function Landing() {
  const { accent } = useTheme();
  return (
    <div className="relative isolate">
      <SceneCanvas key={accent} />
      <div className="relative z-10">
        {/* On a narrow screen the scene sits above the words, beside them on a wide one. */}
        <section
          data-scene="hero"
          className="flex min-h-[calc(100svh-3.5rem)] items-end pb-10 md:landscape:items-center"
        >
          <div className={WRAP}>
            <div className="md:landscape:max-w-md">
              <h1 className="text-4xl leading-tight font-semibold sm:text-5xl">
                Ask several AI models one question
              </h1>
              <p className="mt-5 text-lg text-muted-foreground">
                Nexus sends your question to the models you choose, lets them check each other’s
                answers, and gives you one final answer. It also tells you where they disagree.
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
            </div>
          </div>
        </section>

        <section id="how" aria-labelledby="how-title">
          <h2 id="how-title" className="sr-only">
            How it works
          </h2>
          <ol>
            {STEPS.map((s, i) => (
              <li
                key={s.scene}
                data-scene={s.scene}
                className="flex min-h-svh items-end pb-16 md:landscape:items-center md:landscape:pb-0"
              >
                <div className={WRAP}>
                  <div className="rounded-lg border bg-card p-6 md:landscape:max-w-sm">
                    <p className="text-sm text-muted-foreground">
                      Step {i + 1} of {STEPS.length}
                    </p>
                    <h3 className="mt-2 text-2xl font-semibold">{s.title}</h3>
                    <p className="mt-3 text-muted-foreground">{s.body}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="example" data-scene="example" className={`${WRAP} scroll-mt-14 py-14`}>
          <div className="rounded-lg border bg-card p-5 sm:p-8">
            <h2 className="text-2xl font-semibold">An example answer</h2>
            <p className="mt-2 mb-6 text-muted-foreground">
              We wrote these to show the layout. Your answers come from the models you choose.
            </p>
            <ExampleAnswer />
          </div>
        </section>

        <section id="features" data-scene="features" className={`${WRAP} scroll-mt-14 py-14`}>
          <div className="rounded-lg border bg-card p-5 sm:p-8">
            <h2 className="text-2xl font-semibold">What else you can do</h2>
            <dl className="mt-6 grid gap-x-10 gap-y-7 md:grid-cols-3">
              {FEATURES.map((f) => (
                <div key={f.title}>
                  <dt className="font-semibold">{f.title}</dt>
                  <dd className="mt-1.5 text-muted-foreground">{f.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="desktop" data-scene="desktop" className={`${WRAP} scroll-mt-14 py-14`}>
          <div className="rounded-lg border bg-card p-5 sm:p-8">
            <h2 className="text-2xl font-semibold">Run it on your own computer</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">
              The desktop app has its own database and account, and keeps both on your computer. Use
              it with Ollama or LM Studio and your questions never leave the machine. If you choose
              a hosted model, your question goes to that provider.
            </p>
          </div>
        </section>

        <section data-scene="closing" className="flex min-h-[80svh] items-center">
          <div className="mx-4 rounded-lg border bg-card p-6 text-center sm:mx-auto sm:p-10">
            <h2 className="text-3xl font-semibold sm:text-4xl">Try it with your own question</h2>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <Link to="/register">Create a free account</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/login">Sign in</Link>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
