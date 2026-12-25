export interface JournalChapter {
  title: string;
  paragraphs: string[];
}

export interface ProjectJournal {
  lead: string;
  chapters: JournalChapter[];
}

/** Build stories, keyed by project id. A project without one still gets a page. */
export const projectJournals: Record<string, ProjectJournal> = {
  "polaroidku": {
    "lead": "PolaroidKu is a photo guestbook for weddings and other events. Guests scan a QR code, take photos in the phone browser, add a frame and leave a wish, with no app or account needed.",
    "chapters": [
      {
        "title": "Catching the moment before the shutter",
        "paragraphs": [
          "An earlier version of Live Photo started recording after the guest pressed the shutter, then ran for about two seconds. It could only show what happened after the photo. To get the moments before it, the camera has to be recording already. So with Live Photo on, it records while the viewfinder is open and keeps throwing the old footage away.",
          "Two recorders take turns, half a cycle apart. When the guest presses the shutter, the one that has been running longest becomes the clip. The aim is roughly a second and a half before the photo and half a second after. The timing rules sit in their own small file, away from the camera code, so I can test them without a phone."
        ]
      },
      {
        "title": "Many clips inside one frame",
        "paragraphs": [
          "A photo strip can hold several Live Photos, each shot at a different time and sometimes with a different length. To play them together, I line up every clip on its shutter moment. The browser then draws each one inside its own slot, puts the frame artwork on top and records the result as a single video.",
          "If a clip will not load, or stops moving, its slot shows the still photo instead. Clips that need mirroring are flipped in place, so they line up with their mirrored photo. The video is made while the guest fills in their name and wish. If it fails or runs past its time limit, the framed photo is sent without it."
        ]
      },
      {
        "title": "Rebuilding the frame designer in Rust",
        "paragraphs": [
          "Hosts can design their own frames with text, shapes, pictures and photo slots. The first designer used Fabric.js, a canvas library. Over time one large file came to mix the document, the slot layout, undo and the drawing. I moved that work into a Rust engine that runs in the browser through WebAssembly. The React panels around the canvas stayed.",
          "I moved it in layers. For the slot geometry, I recorded what the old TypeScript code returned, then replayed those cases against the Rust version. After that came the document and undo, then drawing and PNG export, then dragging and selecting. Only then did I remove Fabric. Text editing uses a normal text box placed over the canvas, so typing on a phone keyboard still works."
        ]
      },
      {
        "title": "A landing page made of paper",
        "paragraphs": [
          "The landing page tells its story with moving prints. An earlier version let visitors drag, throw and flip them, but too many movements competed. I tried other directions in throwaway studies and settled on one idea: the same prints carry on through the story as you scroll. They gather into a wheel and open into a wall. Later, one lands inside a small frame designer.",
          "Phones needed extra work. Full-size photos froze the scroll while they were being decoded, so phones now load smaller ones and have less to scroll through. The loading screen could also sit at 91 percent, waiting for heavy frame artwork. I made lighter copies and let the page open before the designer is ready. If loading stalls, visitors get a still version instead."
        ]
      }
    ]
  },
  "genting-drift": {
    "lead": "Genting Drift is a driving game in the browser, set on the road up to Genting Highlands. The road follows real route and height data, so I had to turn a line on a map into something a car can drive on.",
    "chapters": [
      {
        "title": "From a GPS line to a mountain",
        "paragraphs": [
          "The first version drew a road along a GPX route, with simple cone trees and lamps around it. Then I tried driving on an exported 3D map of the area. That map had its own roads, and some sections were very steep. So I made a hybrid. It kept my road and barriers, removed the map's roads, and blended the imported ground into the edge of mine.",
          "Next I rebuilt the scenery in Blender. An early check confirmed that the buildings matched the map, but it did not test whether they blocked the road. Twelve building meshes did. The terrain also had cracks. I rebuilt the ground as one closed surface, moved the buildings clear of the road, and added a test that looks for buildings across its full width."
        ]
      },
      {
        "title": "Joining the climb to the loop",
        "paragraphs": [
          "The first route ran one way and stopped at a barrier. I then changed it to a closed loop near the resort. Later I added a climb of about 13 km from Genting Sempah, through Gohtong Jaya, using OpenStreetMap for the line and public height data for the slope. The two height sources did not agree where the roads meet. I shifted the climb to bring them closer, then blended out the remaining difference over its last kilometre.",
          "Hairpins made one simple question harder: which road is the car on? Two parts of the climb can sit close together at different heights. The search for the nearest road therefore counts height as well as distance. I also changed the road width along the way, from 10 metres to 18, then down to 12 with two lanes, to match the real road better."
        ]
      },
      {
        "title": "Loading the road while driving",
        "paragraphs": [
          "The older version loaded the whole course as one large file. The terrain was a single mesh, so the game could not skip the parts you were not looking at. I cut the course into square cells that load around the car. If the ground nearby is not ready, the game holds the car still, remembers its speed, and lets it go once the wheels can find the road.",
          "When I measured the climb, the picture stopped briefly near the same two places. The cause was the shader for the road verge, the strip beside the road. It was being built in the middle of the drive. Now the game draws every course material on an invisible triangle during loading, so that work is done before you start."
        ]
      },
      {
        "title": "A car made from a parts kit",
        "paragraphs": [
          "The car is a Nissan Silvia S15 model by ZapupaNekra, used under a CC BY 4.0 licence. It came as an exploded kit with many variants and one plain material. A script picks a matching set, puts the parts in place, and assigns paint, glass and lights. Spare bumpers, bonnets, wings and other panels from the kit became the options in the garage.",
          "The full car was heavy to draw while driving, at about 388,000 triangles. For the road, the game merges the chosen parts into fewer meshes, with lighter versions for lower graphics settings. It also leaves out the engine when a bonnet covers it. The garage still shows the full model. The handling is an arcade approximation, with suspension, tyre grip and weight balance tuned for drifting."
        ]
      }
    ]
  },
  "klia-parkops": {
    "lead": "I built D Park Village for one parking company. KLIA ParkOps is a separate rebuild in Next.js, where several companies can share the same booking system and each keeps its own locations, prices and bookings.",
    "chapters": [
      {
        "title": "One system, many front doors",
        "paragraphs": [
          "In this version, the company comes first. Locations, prices, capacity, transport settings, homestays and bookings each belong to one. When someone opens the booking page, the app looks at the web address and finds the company that owns it. The form then hides the company picker and shows that company's locations, prices and options, with its name and colour in the header.",
          "For local development, where there is no custom domain, each company also has a plain booking link with its name in the path. Both routes lead to the same booking form. D Park Village is the company in the setup data, with its three locations. A separate screen is there for adding other companies."
        ]
      },
      {
        "title": "A form that changes shape",
        "paragraphs": [
          "Not every parking company offers a place to stay. The booking form has three steps by default: trip, cars and ride, then details. If a company offers homestays, a stay step appears after the trip. The calendar asks the server which days are full for the chosen parking type and number of cars, so full days show up on the calendar itself.",
          "The ride to the airport needed its own rules. A customer can choose one way, both ways or no ride at all. The form works out the smallest number of shuttle vehicles the group needs from the number of passengers. If the group grows, the vehicle count goes up with it. The price is worked out again on the server as the choices change."
        ]
      },
      {
        "title": "Two ways to fill a car park",
        "paragraphs": [
          "The Laravel version can split one booking across sites. Here I used a simpler rule for new bookings: find one location that can hold every car. Each location has a priority number, and the system tries them in that order. If the first cannot take all the cars for those dates, it moves to the next.",
          "I also explored a second rule, which starts with the location that has the lowest share of its spaces taken. On the dashboard, staff can switch between the two and see where each car on the schedule for today and tomorrow would go. New customer bookings still use the priority order. Both rules live in the same function, so the dashboard and the booking form share the same code."
        ]
      },
      {
        "title": "Following the car after booking",
        "paragraphs": [
          "A parking booking is not finished when the form is sent. The car arrives and gets parked, and the traveller goes to the airport and comes back. I gave bookings a status for each of those stages. When a customer asks for a ride, the system also creates a shuttle entry for each direction, using the drop-off and return times.",
          "Different people need different parts of this, so there are separate roles for company admins, staff, drivers and homestay owners. The admin area covers bookings, locations, shuttles and homestays. It can also read a CSV of older bookings and skip the ones it already has. If it cannot use a row, it gives the row number and a reason."
        ]
      }
    ]
  },
  "gepuklah": {
    "lead": "Gepuklah is a website concept for an ayam gepuk restaurant in Petaling Jaya. The layout and much of the motion follow another food site, and I added a sambal crusher and an order tray.",
    "chapters": [
      {
        "title": "Starting from another site",
        "paragraphs": [
          "The layout is not my original idea. The hero, with giant type on both sides of a round dish, follows the Banh Mi Vietnam website. So do the story section, the opening anatomy panel, the flying menu titles and the wide moving headline. I rebuilt those patterns in Next.js and GSAP, then filled them with chillies, cashews, sambal and Petaling Jaya.",
          "A short loading screen comes first, with three words: crispy, crushed, spicy. Then its dark background closes into the centre as a shrinking circle and shows the page. In the hero, the two halves of the title slide in from opposite sides while the dish scales up and turns into place."
        ]
      },
      {
        "title": "Tying motion to the scroll",
        "paragraphs": [
          "Much of the movement follows the scroll position. The anatomy section opens from a thin diagonal line into a full panel as you scroll. The menu title flies apart in three rows, left and right, as the dishes come in. Chillies and cashews float over the whole page, and each one drifts and turns by a different amount.",
          "Smooth scrolling and scroll animation have to stay in step, so I let GSAP drive both. Lenis moves the page from GSAP's ticker, and every Lenis scroll event tells ScrollTrigger to update. For the floating ingredients, I split the work across two elements. The outer one follows the scroll and the inner one does the gentle bobbing."
        ]
      },
      {
        "title": "A sambal crusher you can tap",
        "paragraphs": [
          "The crushed sambal has its own section, called the Cobek Crush Lab. Each tap on the button makes the chicken mascot grow and tilt for a moment, throws red, yellow and green confetti, and adds one to a counter. Next to it are four spice levels. Changing the level changes the description and what the mascot says in its speech bubble.",
          "The project folder also holds a separate spice section, with a chilli and cashew ratio and a food or drink pairing for each level. The page does not load that one. On the page as it stands, the spice levels sit beside the crusher, so the reading and the tapping happen in the same place."
        ]
      },
      {
        "title": "An order that becomes a message",
        "paragraphs": [
          "The order tray has no payment step behind it. You move through the dishes, add one, and the tray slides into view with the running total. Adding the same dish again raises its quantity instead of making a second line. The tray is saved in the browser, so a refresh does not empty it.",
          "When you send the order, the page writes it out as a WhatsApp message with the items, the total, and a name, table number or pickup note if you gave one. Then it opens WhatsApp with that text ready. This is a concept, so the phone number in the code is only a placeholder."
        ]
      }
    ]
  },
  "exam-portal": {
    "lead": "Exam Portal is an online exam platform for admins, lecturers and students, built over four days. A lot of the logic is about keeping an exam fair when it runs in a browser tab.",
    "chapters": [
      {
        "title": "Roles first, exams second",
        "paragraphs": [
          "I started with accounts, not exams. After the base setup came roles, permissions and a login that sends a one-time code by email. The exam tables, models and rules followed. Then came the first pages for admins, lecturers and students, and after that a round of reworking them. The last day included a lecturer dashboard and requests to join a class.",
          "The database changed along the way. At first an exam simply pointed to a lecturer, a class and a subject. Then I added teaching assignments, which record who teaches what to which class. Each exam is now linked to one of those. The migration goes through existing exams and links each one, creating the assignment if it is missing."
        ]
      },
      {
        "title": "The server owns the clock",
        "paragraphs": [
          "Students see a countdown, but it does not decide anything about the marks. When an attempt starts, the server stores the time it will end. Every save and the final submit check against that stored time. If time is up by then, the attempt is marked as expired and gets no score, whatever the browser says.",
          "Each student gets one attempt per exam. Starting again returns the attempt they already have, with the same end time, so reloading the page does not buy extra minutes. The database also refuses a second attempt for the same student and exam. I wrote tests for both the single attempt and the expired one."
        ]
      },
      {
        "title": "Answers that save themselves",
        "paragraphs": [
          "The first version of the exam logic could start and submit an attempt, with nothing in between. When I built the student pages, I added saving for each answer. A multiple choice answer saves when you pick it. A written answer saves when you leave the box or move with the previous and next buttons.",
          "The exam page shows one question at a time, with a numbered grid beside it. The grid marks which questions are answered and which one you are on. A small line shows when the last save happened. Before the final submit, a review page lists every question with the answer you gave, or a note that there is none."
        ]
      },
      {
        "title": "Marking by machine and by hand",
        "paragraphs": [
          "Multiple choice questions are marked the moment a student submits. Written answers wait for the lecturer, who gives marks and feedback. An exam with only multiple choice is graded straight away. One with written questions stays as submitted until the last written answer has been marked, and only then becomes graded.",
          "A few rules protect the exam itself. It cannot be published unless every multiple choice question has at least two options and exactly one correct answer. Once a student has started it, the questions can no longer be changed. Publishing, submitting and marking are all written to an activity log that the lecturer can open."
        ]
      }
    ]
  },
  "tiktok-dj": {
    "lead": "TikTok DJ lets people watching a live stream request songs by typing in the chat. It joins three things: the chat, a music player and an overlay on the stream.",
    "chapters": [
      {
        "title": "From a chat message to a song",
        "paragraphs": [
          "A viewer types \"req:\" and a song name in the TikTok Live chat. A small Node.js server reads the message, searches for a match and adds it to the queue. Results longer than eight minutes are skipped. The sound goes through a virtual audio cable, so the streaming software can pick it up like any other input.",
          "When nobody is requesting anything, the server plays from a shuffled playlist, so there is still music on the stream. The next request plays when the current track ends. Viewers can cancel their own song by its position in the queue, but not someone else's. The queue holds up to twenty songs."
        ]
      },
      {
        "title": "Lyrics from four places",
        "paragraphs": [
          "Lyrics can come from four places, tried in order. The server first checks the ones it has saved before. Then it looks for lyrics that already have timestamps. If there are none, it takes plain text and spreads the lines across the length of the song. That timing is only a guess, but it gives the screen something to show.",
          "The fourth place is a speech recognition model. When no timed lyrics are found, it works through the track in the background and writes its own timed lines. When it finishes, those lines replace the guess, even in the middle of the song. The server first checks that the same song is still playing, so late lyrics do not land on the wrong track."
        ]
      },
      {
        "title": "Skipping without a double jump",
        "paragraphs": [
          "Skipping has a small trap. The player runs as a separate program, and when it closes, the server moves to the next song. A skip also closes the player, so one skip could count twice and jump over a song. To stop that, each stop raises a number, and a closing player with an old number is ignored.",
          "The overlay is a web page added to the streaming software. The server sends it the full state when something changes, and a small tick every second for the progress bar and the queue countdowns. There are two layouts. The portrait one has scrolling lyrics with the current line lit up. The wide one shows the song and the queue, without lyrics."
        ]
      },
      {
        "title": "Replies on screen, and coins",
        "paragraphs": [
          "The first version showed replies on the overlay and also tried to send them to the TikTok chat. I took the chat part out. Replies now appear only as short messages on the overlay, such as your place in the queue and a rough waiting time. The connection to the live chat became simpler too, because it only needs to listen.",
          "I also added coins. Viewers collect them from likes, gifts and a daily bonus, and a song request costs ten. Cancel your request and the coins come back. Coins are only taken once a match has been found, so a failed search costs nothing. The wide overlay also gained a list of the top ten coin holders."
        ]
      }
    ]
  },
  "ai-chat-platform": {
    "lead": "A chat app looks simple until the reply starts arriving in pieces. I worked on the frontend of a chat assistant for organisations, from the streaming conversation to the admin screens around it.",
    "chapters": [
      {
        "title": "Replies that arrive in pieces",
        "paragraphs": [
          "The chat screen came first, and streaming followed about a week later. When you send a message, I add an empty reply to the conversation straight away. As text arrives from the server, that same reply grows in place. You can stop it halfway with the stop button, or by pressing Enter while it is still writing.",
          "The stream does not arrive in neat lines. One chunk can end in the middle of a message, so the reader keeps the unfinished part and waits for the next chunk. An early version also had to separate messages that arrived joined together on one line. The same stream carries the new chat's id and any error, and each is handled in its own way."
        ]
      },
      {
        "title": "Starting a chat without an address",
        "paragraphs": [
          "At first, chats were saved only in the browser, which could give each one an id straight away. When they moved to the server, a new chat had no id until the server replied. The first message is also typed on a different page. So I hold it in the browser session, open the chat page and send it from there, only once. When the id arrives, the address bar updates without a reload.",
          "Errors needed their own place too. The first versions of the stream reader had no case for an error sent inside the stream. I added one later, so the problem now shows inside the reply itself, with an icon and a different style."
        ]
      },
      {
        "title": "Finding an old conversation",
        "paragraphs": [
          "Search opens with Ctrl or Command and K. With nothing typed, it lists recent chats. Once you type, it switches to search results. Both lists load more as you scroll near the bottom, and also when the first page is too short to fill the box. Hovering over a chat starts loading it before you click."
        ]
      },
      {
        "title": "One app, different branding",
        "paragraphs": [
          "Admins can set the name, logo, browser icon and main colour. I kept the colour choice to one value and let the stylesheet handle the other colours in light and dark mode. If a logo link is broken, the app falls back to the default image. The settings form shows a live preview of the logo and icon.",
          "What you see also depends on your role. The sidebar checks your permissions and leaves out the items you do not have access to. On the roles page, permissions are grouped by area in folding sections, and admins turn each one on or off with a switch."
        ]
      }
    ]
  },
  "forth-north": {
    "lead": "Forth North is a Kuala Lumpur software and cloud company. I was the main frontend developer on its website. Many of its pages are alike, so I built them from shared parts.",
    "chapters": [
      {
        "title": "One layout for every service",
        "paragraphs": [
          "The site has five service pages. They all follow the same order: a hero, a short explanation, what you get, why choose it, how it is delivered, and where it is used. Each part is its own component, and the words live in a separate data file. The page itself mostly puts the pieces together.",
          "Page titles and descriptions took a second pass. At first each page carried its own block of search and sharing details. A few days later I moved them all into one file, and each page now just asks for its entry. I also added a sitemap and a robots file."
        ]
      },
      {
        "title": "A theme button Firefox ignored",
        "paragraphs": [
          "The light and dark switch opens as a circle that grows from the button until it covers the page. It relies on a browser feature called view transitions. In Firefox the button did nothing, because the code called that feature without first checking that it was there.",
          "The fix was a simple check. If the browser supports view transitions, you see the circle. If not, the theme changes at once, with no animation. The choice is saved in both cases, so the button does its job with or without the animation."
        ]
      },
      {
        "title": "Small fixes for smaller screens",
        "paragraphs": [
          "Later I fixed how the page scrolls. Links that jump to a section now stop a little earlier, leaving space at the top. I also wrapped the page content so that anything too wide is cut off instead of making the page scroll sideways. In the same change I corrected a few links that still pointed to old addresses.",
          "The next day I went through the service and solution pages for smaller screens. The spacing between sections used to jump from small to large in one step, so I added sizes in between. Headings, certification badges and the main button also got smaller versions. On phones, that button is now set to fill the width."
        ]
      }
    ]
  },
  "crewing-go": {
    "lead": "Crewing Go helps planners move offshore crew to and from their work sites. I was the main frontend developer, and these notes are about its tables, forms and calendars.",
    "chapters": [
      {
        "title": "The same trips, two ways",
        "paragraphs": [
          "Planners can see trips as a table or as a calendar. The calendar has month, week, day and agenda views, and single keys switch between them. Those shortcuts pause while you are typing in a field or have a trip open. On small screens, the table and calendar tabs become a dropdown.",
          "Each trip's status has its own colour, and both views use it. Later I made the status dot pulse in the table for trips that leave today but are still drafts. It sits in the same status label as every other row, so it did not need another column."
        ]
      },
      {
        "title": "One form for both directions",
        "paragraphs": [
          "People travel out and later travel back. I reworked the scheduling form so a planner can handle both directions in one request, as two steps. A planner can start fresh or pick a similar trip that already exists. The crew list then shows the people you selected together with those already on that trip.",
          "Moving between the steps needed a second try. My first version cleared the chosen trip every time you changed step. About ten days later I made the form remember the choice for each step, so you can go forward and back. Times changed too. The edit form used to copy the departure time into arrival. Now changing departure sets arrival one hour later."
        ]
      },
      {
        "title": "A full year on one page",
        "paragraphs": [
          "Another calendar shows twelve months at once, with crew numbers on the days that have data. It scrolls to today when it opens. While working on a Safari problem, I tried making it scroll only once for each location. A few days later I took that change out again. A small Safari change to a dashboard chart, made the same day, stayed in.",
          "The rule for which days you can click also changed. Past days used to be switched off, even when they had data. I removed that part of the rule, so a day is now disabled only when it has no data. Planners can open earlier dates and look back at them."
        ]
      },
      {
        "title": "Roles and colours admins control",
        "paragraphs": [
          "Permissions are grouped by area in folding sections. Each section shows how many are switched on, with a small progress bar, so you can get a sense of a role without opening everything. For the theme, admins choose a ready-made colour or pick their own. From a custom colour, the app works out the button, sidebar and text shades.",
          "The chosen theme was first remembered only in the browser. I later saved it with the system settings, so it is loaded from there. The colour picker also checks the space around its button. It opens above or below, and lines up to the left or right, depending on where there is room."
        ]
      }
    ]
  },
  "myimu": {
    "lead": "MyIMU Web is a staff dashboard built by a larger team. I contributed to the mentoring and assessment screens, which are mostly filters, charts and tables.",
    "chapters": [
      {
        "title": "Filters you can keep in a link",
        "paragraphs": [
          "I started with an assessment report. Staff choose a programme, module, semester and assessment, and the page explains what to select until those are set. The choices live in the page address, so a refresh keeps them. At first every filter allowed one value. A few days later I added filters that accept several values at once.",
          "I also gave some table columns fixed sizes and let long text wrap, so a long learning outcome can be read in full. Next came exports, first as a spreadsheet and then as a PDF. The file name is built from the chosen filters and the date, and a message tells you if the export fails."
        ]
      },
      {
        "title": "Charts that group the small slices",
        "paragraphs": [
          "The mentoring overview is mostly charts. I built the interface first with sample data, then connected the charts to the real service in stages. Some of the charts can have many small groups. For those I wrote a helper that keeps the three largest and adds the rest together as Others.",
          "Hovering over Others lists what is inside it, and a larger view shows every group. That larger view began as separate code in several charts. A week later I moved it into one shared window that can show different chart types, with room for a table beside the chart."
        ]
      },
      {
        "title": "A table with three levels",
        "paragraphs": [
          "The results table used to have two levels, modules and their assessments. I rebuilt it with a third, for the parts of each assessment, so each level opens from the one above. Later I taught the search about that shape. It checks a row and then everything under it, so a match deep inside still keeps its module on the page.",
          "The filters became stricter in the same change. Some used to accept partial matches, and now they match the exact value you pick. I also fixed the button that opens every row. The first module is open from the start, so its label now checks whether all rows are open, instead of just some."
        ]
      }
    ]
  },
  "bolajom": {
    "lead": "BolaJom Arena is a dashboard for people who run sports courts. It is still in development and the bookings are sample data, so this is a look at the interface so far.",
    "chapters": [
      {
        "title": "Starting with the frame",
        "paragraphs": [
          "I began with a set of ready-made interface parts and table tools, then put the dashboard layout around them: a sidebar, a header and light and dark themes. The dashboard page came next, with summary cards, a revenue chart and four quick actions. The chart picks out the current month in the main colour.",
          "The bookings page started as grey boxes that marked where things would go. In the next round a working calendar and booking forms took their place. The cards at the top add up the sample bookings, including the month's total and what is still unpaid, and they follow the date you are viewing."
        ]
      },
      {
        "title": "A column for every court",
        "paragraphs": [
          "The same bookings can be shown by day, week, month or year, as an agenda, or as a plain table. The page opens on a view with one column for each court, so you can compare courts side by side. It needs width, so on a phone the page suggests the daily or monthly view instead.",
          "When bookings on a court overlap, they share the width of its column. A booking with no clash takes all of it. The visible hours can be changed in settings. If a booking falls outside those hours, the calendar stretches to include it, so an early or late game does not disappear."
        ]
      },
      {
        "title": "Moving and blocking time",
        "paragraphs": [
          "You can drag a booking to a new time. Each hour is split into four drop areas, so bookings land on the quarter hour and keep their original length. Owners can also mark a court as unavailable. That blocked time is added to the calendar as a grey entry, with a reason if you give one.",
          "For now, booking changes stay in the open page. The calendar starts from sample bookings and updates its own copy, and the code marks where the real service should connect. Display settings, such as visible hours and working hours, are saved in cookies so they are still there on the next visit."
        ]
      }
    ]
  },
  "d-park-village": {
    "lead": "D Park Village parks cars at three sites near KLIA. I started with a landing page and a map, then worked towards a booking flow that checks how many spaces are left before anyone pays.",
    "chapters": [
      {
        "title": "The map came before the booking",
        "paragraphs": [
          "The first things I built on top of Laravel and Livewire were for the public site. I made a landing page, a map of the three parking sites, a floating menu that scrolls to each section, and a block for reviews. English and Malay text came next, along with the first version of a booking form.",
          "By January 2025 the form had grown into four steps with a progress bar. You could click from flight details to the summary, but the rules behind each step were still empty. In April 2026 I rebuilt that page around real data: parking types, sites, the number of spaces at each one, vehicles, add-ons and payment."
        ]
      },
      {
        "title": "Keeping a group's cars together",
        "paragraphs": [
          "A booking can hold more than one car, and the spaces are spread across three sites. So the system has to choose where each car goes, not just count what is free. It first looks for one site that can take every car in the booking. Only when no single site fits does it split them, starting with the site that has the most room.",
          "I also explored what to say when the dates are too full. The allocation code can work out how many cars would still fit. It can also try the same length of trip one or two days earlier or later, and return up to three suggestions. That part is written and tested, but the booking page does not show it yet. For now it asks the customer to try other dates."
        ]
      },
      {
        "title": "Holding a space until payment",
        "paragraphs": [
          "A space can disappear while someone is still filling in the form. So the page checks again just before checkout, and stops if the space has gone. Once a booking is created, it holds its space while the customer pays. That hold has a time limit. When it runs out, the space counts as free again, and a scheduled job cancels the unpaid booking.",
          "I later made the form remember its draft for the session. Restoring it takes more than filling the boxes back in, because the dates may have sold out since. The page checks the dates and spaces again, then moves you back to an earlier step if something no longer fits. There is also a button to clear the draft and start over."
        ]
      },
      {
        "title": "Bringing the old spreadsheet along",
        "paragraphs": [
          "Older bookings lived in a spreadsheet, so I wrote an importer for it. It reads the Malay column names, splits several number plates out of one cell, and turns spreadsheet dates into real ones. If a row lists more cars than plates, it adds placeholders. If the notes mention a cancellation, the booking comes in as cancelled.",
          "The tricky part was importing the same file twice. A row number is a weak way to recognise a booking, because rows can move between exports. So I build a key from the booking details instead, and the importer still recognises the older key based on row numbers. If a row moves but its details stay the same, its booking is updated, not copied. Imported and new bookings sit in the same Filament admin panel."
        ]
      }
    ]
  }
};
