export interface AboutRole {
  id: string;
  company: string;
  role: string;
  period: string;
  description: string;
}

export interface AboutToolGroup {
  id: string;
  label: string;
  tools: string[];
  tone?: "default" | "accent";
}

export interface AboutContent {
  titleTop: string;
  titleBottom: string;
  location: string;
  tagline: string;
  statement: string;
  statementAccent: string;
  statementDetail: string;
  experienceTitle: string;
  experienceIntro: string;
  roles: AboutRole[];
  toolsTitle: string;
  toolGroups: AboutToolGroup[];
  recognitionTitle: string;
  recognition: Array<{ id: string; title: string; detail: string }>;
  resumeHref: string;
}

export const aboutData: AboutContent = {
  titleTop: "Hafiy",
  titleBottom: "Aiman",
  location: "Kuala Lumpur, Malaysia",
  tagline:
    "Software engineer who works across the stack and cares most about the part people touch.",
  statement: "I like building things that can make life easier.",
  statementAccent: "easier.",
  statementDetail:
    "I knew that back in high school, while everyone around me was still choosing a university path. The rest has been learning how to build them well.",
  experienceTitle: "Where I've worked",
  experienceIntro: "Contract and internship roles, newest first.",
  roles: [
    {
      id: "forth-north",
      company: "Forth North",
      role: "Software Engineer, Front-End (Contract)",
      period: "Apr 2025 - Apr 2026",
      description:
        "Developed and maintained production frontends with Next.js, React and TypeScript, working with designers and backend engineers. Improved performance through code splitting, caching and reusable component patterns.",
    },
    {
      id: "todak-digitech",
      company: "Todak Digitech",
      role: "Software Developer Intern",
      period: "Aug 2024 - Jan 2025",
      description:
        "Built and deployed web applications with Laravel, Livewire and Vue.js, in a team with UI/UX, a project manager and a senior developer.",
    },
    {
      id: "fresh-futures",
      company: "Fresh Futures",
      role: "Web Scraping Intern",
      period: "Aug 2021 - Jan 2022",
      description:
        "Automated data collection with Python, Beautiful Soup and Selenium, then audited the collected datasets for errors.",
    },
  ],
  toolsTitle: "What I reach for",
  toolGroups: [
    {
      id: "frontend",
      label: "Frontend",
      tools: ["Next.js", "React", "TypeScript", "TanStack", "Tailwind CSS", "GSAP"],
      tone: "accent",
    },
    {
      id: "backend",
      label: "Backend",
      tools: ["Laravel", "Livewire", "PostgreSQL", "Supabase"],
    },
    {
      id: "mobile",
      label: "Mobile",
      tools: ["Flutter", "Android Studio"],
    },
  ],
  recognitionTitle: "Recognition",
  recognition: [
    {
      id: "rise",
      title: "Silver Medal, RISE 2024",
      detail:
        "Awarded to VolunteerVibes at the International Research and Innovation Symposium.",
    },
    { id: "dean", title: "Dean's Award", detail: "Universiti Tun Hussein Onn Malaysia." },
    {
      id: "flutter",
      title: "Flutter & Dart, The Complete Guide",
      detail: "Course certificate, Udemy.",
    },
  ],
  resumeHref: "/cv/1Apr26ResumeHafiy.pdf",
};
