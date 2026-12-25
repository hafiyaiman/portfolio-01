export type ProjectCategory = "product" | "client" | "experiment" | "study";

export interface Project {
  id: string;
  title: string;
  kind: string;
  category: ProjectCategory;
  /** Year the work started. The page groups by it, newest first. */
  year: number;
  description: string;
  role: string;
  stack: string[];
  image?: { src: string; alt: string };
  href?: { url: string; label: string };
}

export const projectCategories: Array<{ id: ProjectCategory; label: string }> = [
  { id: "product", label: "My products" },
  { id: "client", label: "Client and team work" },
  { id: "experiment", label: "Experiments" },
  { id: "study", label: "University" },
];

export const projectsIntro = {
  title: ["All", "Works"],
  description:
    "The home page is the short version. This is everything: products, client work, experiments and the university projects that started it.",
};

export const projectsData: Project[] = [
  {
    id: "polaroidku",
    title: "PolaroidKu",
    kind: "Event photo sharing and digital guestbook",
    category: "product",
    year: 2026,
    description:
      "Wedding and event guests scan a QR code, take framed Polaroid-style photos and leave a wish in one shared gallery, with no app or account. They can also record a voice wish that only the host hears. Hosts design the frames, approve what appears and export the guestbook.",
    role: "Everything, from the guest camera to billing and deployment",
    stack: ["Next.js", "TypeScript", "Rust and WebAssembly", "PostgreSQL", "Cloudflare"],
    image: {
      src: "/img/works/polaroidku.webp",
      alt: "PolaroidKu showing a framed wedding photo on a phone camera screen",
    },
    href: { url: "https://www.polaroidku.com", label: "Visit PolaroidKu" },
  },
  {
    id: "genting-drift",
    title: "Genting Drift",
    kind: "Browser driving game",
    category: "experiment",
    year: 2026,
    description:
      "A 3D drive up the Genting Highlands road, built from real route and height data. It has its own car physics, a garage and graphics settings, and runs in the browser.",
    role: "Design, physics, 3D world and interface",
    stack: ["React Three Fiber", "Three.js", "Rapier", "Blender"],
    image: {
      src: "/img/works/genting-drift.webp",
      alt: "Genting Drift pause screen artwork of a hilltop car meet at sunset",
    },
    href: { url: "/game", label: "Drive it" },
  },
  {
    id: "klia-parkops",
    title: "KLIA ParkOps",
    kind: "Booking platform for airport parking operators",
    category: "product",
    year: 2026,
    description:
      "One system that several parking companies can share, each with its own branding, prices, locations and booking domain. Customers book parking, shuttles and homestays, and operators run them from a dashboard.",
    role: "Design and full-stack development",
    stack: ["Next.js", "TypeScript", "Drizzle ORM", "PostgreSQL"],
  },
  {
    id: "gepuklah",
    title: "Gepuklah",
    kind: "Restaurant website concept",
    category: "experiment",
    year: 2026,
    description:
      "A scroll-driven page for an ayam gepuk restaurant in Petaling Jaya. You crush the sambal by tapping it, pick a spice level and fill an order tray made to hand off to WhatsApp.",
    role: "Design, motion and frontend",
    stack: ["Next.js", "TypeScript", "GSAP", "Tailwind CSS"],
  },
  {
    id: "exam-portal",
    title: "Exam Portal",
    kind: "Online examination platform",
    category: "experiment",
    year: 2026,
    description:
      "Lecturers build and grade exams, and students sit them against a time limit enforced on the server. Answers save as they go, multiple choice is marked automatically and open text is marked by hand.",
    role: "Solo build, finished in four days",
    stack: ["Laravel", "Livewire", "Tailwind CSS", "MySQL"],
  },
  {
    id: "tiktok-dj",
    title: "TikTok DJ",
    kind: "Song requests for live streams",
    category: "experiment",
    year: 2026,
    description:
      "Viewers request songs through TikTok Live chat, and an overlay shows the current track, the queue and lyrics in time with the music.",
    role: "Solo build",
    stack: ["Node.js", "Express", "Socket.IO"],
  },
  {
    id: "ai-chat-platform",
    title: "AI Chat Platform",
    kind: "Chat assistant for organisations",
    category: "client",
    year: 2026,
    description:
      "A web app where members of an organisation chat with AI models and return to saved conversations, with an admin side for managing people and access.",
    role: "Frontend development",
    stack: ["Next.js", "TypeScript", "TanStack Query", "Tailwind CSS"],
  },
  {
    id: "forth-north",
    title: "Forth North",
    kind: "Company website",
    category: "client",
    year: 2026,
    description:
      "The marketing site for a Kuala Lumpur software and cloud company, with service and solution pages, a contact form and light and dark themes.",
    role: "Main frontend developer",
    stack: ["Next.js", "TypeScript", "Tailwind CSS", "Motion"],
    image: {
      src: "/img/works/forth-north.webp",
      alt: "Forth North share card reading Your Digital Transformation Partner",
    },
    href: { url: "https://www.forthnorth.com", label: "Visit Forth North" },
  },
  {
    id: "digital-invitation",
    title: "Digital Invitation",
    kind: "Event invitations and RSVP",
    category: "product",
    year: 2025,
    description:
      "A mobile-first invitation that keeps the look of a printed card. Guests reply in a few taps and organisers see attendance as it comes in.",
    role: "Design and full-stack development",
    stack: ["Next.js", "TypeScript", "Supabase"],
    image: {
      src: "/img/works/kad-undangan.webp",
      alt: "Digital Invitation preview",
    },
  },
  {
    id: "crewing-go",
    title: "Crewing Go",
    kind: "Offshore crew management",
    category: "client",
    year: 2025,
    description:
      "Planners schedule and track the arrival and departure of offshore personnel, with crew schedules, fleet trips, transport manifests and approvals in one place.",
    role: "Main frontend developer",
    stack: ["Next.js", "TypeScript", "TanStack Query", "Tailwind CSS"],
  },
  {
    id: "myimu",
    title: "MyIMU Web",
    kind: "University staff dashboard",
    category: "client",
    year: 2025,
    description:
      "The web side of IMU University's MyIMU app, bringing timetables, attendance and announcements into one signed-in dashboard.",
    role: "Frontend contributor on the mentoring and assessment screens, in a larger team",
    stack: ["Next.js", "TypeScript", "TanStack Query", "Tailwind CSS"],
  },
  {
    id: "bolajom",
    title: "BolaJom Arena",
    kind: "Sports court booking dashboard, in development",
    category: "client",
    year: 2025,
    description:
      "A dashboard for venue owners to manage courts, bookings and blocked-out times on a full calendar.",
    role: "Dashboard frontend, with a small part of the API",
    stack: ["Next.js", "TypeScript", "Tailwind CSS", "Express"],
  },
  {
    id: "d-park-village",
    title: "D Park Village",
    kind: "Airport parking booking",
    category: "client",
    year: 2024,
    description:
      "Travellers choose dates, vehicles and add-ons and pay online. Staff manage bookings and parking quotas in an admin panel, and a full site spills over to the next one automatically.",
    role: "Design and full-stack development",
    stack: ["Laravel", "Livewire", "Filament", "Tailwind CSS"],
    image: {
      src: "/img/works/d-park-village.webp",
      alt: "D Park Village home page reading Park Affordably, Travel Confidently",
    },
  },
  {
    id: "split-together",
    title: "Split Together",
    kind: "Expense splitting app",
    category: "product",
    year: 2024,
    description:
      "Add who paid for what and see who owes whom straight away. Made for people who don't enjoy finance tools.",
    role: "Design and frontend",
    stack: ["Next.js"],
    image: {
      src: "/img/works/split-bills.webp",
      alt: "Split Together home page reading Split bills online and know who pays whom",
    },
    href: { url: "https://split-together.hafiyai.link/", label: "Open Split Together" },
  },
  {
    id: "volunteervibes",
    title: "VolunteerVibes",
    kind: "Volunteering mobile app",
    category: "study",
    year: 2024,
    description:
      "My degree project, a mobile app for a more meaningful volunteering experience. It won a Silver Medal at RISE 2024.",
    role: "Solo degree project",
    stack: ["Flutter"],
  },
  {
    id: "e-pocket-musafir",
    title: "e-Pocket Musafir",
    kind: "Android app for Muslim travellers",
    category: "study",
    year: 2021,
    description:
      "My diploma project, an Android app that gives Muslim travellers religious information on the road.",
    role: "Diploma project",
    stack: ["Android Studio"],
  },
];
