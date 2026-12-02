/**
 * Building-level Offices (each with its designated Faculty & Staff) and Rooms.
 * Keys are matched loosely against building names (case-insensitive).
 */

export const BUILDING_DIRECTORY = {
  "academic building": {
    offices: [
      {
        id: "acad-ed-dept",
        floor: "1st Floor",
        name: "Education Department Office",
        staff: [
          {
            name: "EDUCATION DEPT. HEAD (PLACEHOLDER)",
            rank: "Associate Professor",
            position: "Head, Education Department",
            email: "education@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "EDUCATION FACULTY 1 (PLACEHOLDER)",
            rank: "Assistant Professor I",
            position: "Education Department",
            email: "ed.faculty1@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "EDUCATION FACULTY 2 (PLACEHOLDER)",
            rank: "Instructor I",
            position: "Education Department",
            email: "ed.faculty2@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "EDUCATION DEPT. STAFF (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Department Support",
            email: "ed.staff@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "acad-qa",
        floor: "1st Floor",
        name: "Quality Assurance and Accreditation Office",
        staff: [
          {
            name: "QA COORDINATOR (PLACEHOLDER)",
            rank: "Faculty / Coordinator",
            position: "Quality Assurance & Accreditation Office",
            email: "qa@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "QA STAFF (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Accreditation Support",
            email: "qa.staff@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "acad-htm-dept",
        floor: "1st Floor",
        name: "Hotel and Tourism Management Department Office (H.T.M Dept. Office)",
        staff: [
          {
            name: "HTM DEPT. HEAD (PLACEHOLDER)",
            rank: "Assistant Professor",
            position: "Head, Hotel & Tourism Management Department",
            email: "htm@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "HTM FACULTY 1 (PLACEHOLDER)",
            rank: "Instructor I",
            position: "H.T.M Department",
            email: "htm.faculty1@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "acad-ahms",
        floor: "1st Floor",
        name: "AHMS Office",
        staff: [
          {
            name: "AHMS OFFICER (PLACEHOLDER)",
            rank: "Faculty / Coordinator",
            position: "AHMS Office",
            email: "ahms@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "acad-igp",
        floor: "2nd Floor",
        name: "IGP Office",
        staff: [
          {
            name: "IGP COORDINATOR (PLACEHOLDER)",
            rank: "Administrative Officer",
            position: "Income Generating Projects Office",
            email: "igp@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "acad-director",
        floor: "2nd Floor",
        name: "Campus Director's Office",
        staff: [
          {
            name: "CAMPUS DIRECTOR (PLACEHOLDER)",
            rank: "Professor / Campus Official",
            position: "Campus Director",
            email: "director@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "EXECUTIVE STAFF (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Campus Director's Office",
            email: "director.staff@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "acad-hrmd",
        floor: "2nd Floor",
        name: "HRMD Office",
        staff: [
          {
            name: "HRMD OFFICER (PLACEHOLDER)",
            rank: "Administrative Officer",
            position: "Human Resource Management & Development",
            email: "hrmd@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [
      { floor: "1st Floor", name: "Science Laboratory (Room 14)" },
      { floor: "1st Floor", name: "Math (Room 15)" },
      { floor: "2nd Floor", name: "Multimedia Room 3" },
      { floor: "2nd Floor", name: "BSHM Classroom (Room 4)" },
      { floor: "3rd Floor", name: "Function Hall" },
    ],
  },

  "saso building": {
    offices: [
      {
        id: "saso-main",
        floor: "",
        name: "SASO Office",
        staff: [
          {
            name: "SASO HEAD (PLACEHOLDER)",
            rank: "Faculty / Coordinator",
            position: "Head, Student Affairs and Services Office",
            email: "saso@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "SASO STAFF 1 (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Student Organizations & Welfare",
            email: "saso.staff1@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [
      { floor: "", name: "Dance Room" },
      { floor: "", name: "Workout/Gym Room" },
    ],
  },

  "it building": {
    offices: [
      {
        id: "itb-hrd",
        floor: "1st Floor",
        name: "Human Resource and Development Office",
        staff: [
          {
            name: "HRD OFFICER (PLACEHOLDER)",
            rank: "Administrative Officer",
            position: "Human Resource & Development Office",
            email: "hrd@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "HRD STAFF (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Personnel & Records",
            email: "hrd.staff@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "itb-cashier",
        floor: "1st Floor",
        name: "Cashiering and Disbursing Office",
        staff: [
          {
            name: "CASHIERING OFFICER (PLACEHOLDER)",
            rank: "Administrative Officer",
            position: "Cashiering & Disbursing Office",
            email: "cashier@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "DISBURSING STAFF (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Collections & Receipts",
            email: "cashier.staff@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "itb-accounting",
        floor: "1st Floor",
        name: "Accounting Office",
        staff: [
          {
            name: "CAMPUS ACCOUNTANT (PLACEHOLDER)",
            rank: "Administrative Officer",
            position: "Accounting Office",
            email: "accounting@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "ACCOUNTING STAFF (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Student Ledgers & Billing",
            email: "accounting.staff@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "itb-it-faculty",
        floor: "1st Floor",
        name: "IT Faculty Office",
        staff: [
          {
            name: "ENGR. JOSEPH JAYMEL S. MORPOS",
            rank: "Assistant Professor I",
            position: "Head, Information Technology Department",
            email: "josephjaymel.morpos@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "IT FACULTY MEMBER 2 (PLACEHOLDER)",
            rank: "Instructor I",
            position: "Information Technology Department",
            email: "it.faculty2@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "IT FACULTY MEMBER 3 (PLACEHOLDER)",
            rank: "Instructor I",
            position: "Information Technology Department",
            email: "it.faculty3@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "IT FACULTY MEMBER 4 (PLACEHOLDER)",
            rank: "Instructor I",
            position: "Information Technology Department",
            email: "it.faculty4@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [
      { floor: "2nd Floor", name: "ITB 201 - IT Lecture Room" },
      { floor: "2nd Floor", name: "IT Room 2 - Lecture Room" },
      { floor: "2nd Floor", name: "ITB 203 - Computer Laboratory" },
      { floor: "2nd Floor", name: "IT Room 4 - Lecture Room" },
      { floor: "2nd Floor", name: "IT Room 5 - Lecture Room" },
      { floor: "2nd Floor", name: "ITB 205 - Multimedia Room" },
    ],
  },

  "library": {
    offices: [
      {
        id: "lib-info-desk",
        floor: "1st Floor",
        name: "Information Desk",
        staff: [
          {
            name: "LIBRARY DESK STAFF (PLACEHOLDER)",
            rank: "Library Staff",
            position: "Information & Circulation Desk",
            email: "library.desk@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "lib-librarian",
        floor: "1st Floor",
        name: "Librarian's Office",
        staff: [
          {
            name: "CHIEF LIBRARIAN (PLACEHOLDER)",
            rank: "Librarian",
            position: "Campus Library",
            email: "library@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [
      { floor: "1st Floor", name: "Electronic Room" },
    ],
  },

  "business management building": {
    offices: [
      {
        id: "bmb-clinic",
        floor: "",
        name: "University Clinic",
        staff: [
          {
            name: "UNIVERSITY NURSE / PHYSICIAN (PLACEHOLDER)",
            rank: "Health Services Personnel",
            position: "University Clinic",
            email: "clinic@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "bmb-ipdo",
        floor: "",
        name: "IPDO",
        staff: [
          {
            name: "IPDO COORDINATOR (PLACEHOLDER)",
            rank: "Administrative Officer",
            position: "Institutional Planning & Development Office",
            email: "ipdo@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "bmb-bac",
        floor: "",
        name: "BAC Secretariat Office",
        staff: [
          {
            name: "BAC SECRETARIAT HEAD (PLACEHOLDER)",
            rank: "Administrative Staff",
            position: "Bids and Awards Committee Secretariat",
            email: "bac@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "bmb-spo",
        floor: "",
        name: "Student Publication Office (SPO)",
        staff: [
          {
            name: "SPO ADVISER (PLACEHOLDER)",
            rank: "Faculty Adviser",
            position: "Student Publication Office",
            email: "spo@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [
      { floor: "", name: "Mock Room" },
    ],
  },

  "old technology building": {
    offices: [],
    rooms: [
      { floor: "", name: "BEED ROOM 1" },
      { floor: "", name: "SCIENCE STOCK ROOM" },
      { floor: "", name: "BIOLOGY LABORATORY" },
      { floor: "", name: "PHYSICS/CHEMISTRY LABORATORY" },
      { floor: "", name: "BEED ROOM 2" },
      { floor: "", name: "BSED MATH - ROOM 8A" },
      { floor: "", name: "IND. TECH. ROOM B" },
      { floor: "", name: "ROOM 10" },
      { floor: "", name: "ROOM 5" },
      { floor: "", name: "BTVTED-FSM LABORATORY ROOM" },
    ],
  },

  "rotc & ssg building": {
    offices: [
      {
        id: "rotc-ssg",
        floor: "",
        name: "SUPREME STUDENT GOVERNMENT OFFICE (SSG)",
        staff: [
          {
            name: "SSG ADVISER (PLACEHOLDER)",
            rank: "Faculty Adviser",
            position: "Supreme Student Government Office",
            email: "ssg@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
      {
        id: "rotc-office",
        floor: "",
        name: "ROTC OFFICE",
        staff: [
          {
            name: "ROTC COMMANDANT (PLACEHOLDER)",
            rank: "ROTC Officer",
            position: "ROTC Unit",
            email: "rotc@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [],
  },

  "technology building": {
    offices: [
      {
        id: "tech-ind-office",
        floor: "",
        name: "INDUSTRIAL TECHNOLOGY OFFICE",
        staff: [
          {
            name: "IND. TECH. DEPT. HEAD (PLACEHOLDER)",
            rank: "Assistant Professor",
            position: "Head, Industrial Technology Department",
            email: "indtech@evsu.edu.ph",
            avatar: "",
          },
          {
            name: "IND. TECH. FACULTY 1 (PLACEHOLDER)",
            rank: "Instructor I",
            position: "Industrial Technology Department",
            email: "indtech.faculty1@evsu.edu.ph",
            avatar: "",
          },
        ],
      },
    ],
    rooms: [
      { floor: "", name: "SUPPLY AND EQUIPMENT STORAGE" },
    ],
  },
};

export function getBuildingDirectory(buildingName = "") {
  const norm = String(buildingName).trim().toLowerCase();
  if (!norm) return { offices: [], rooms: [] };

  if (BUILDING_DIRECTORY[norm]) return BUILDING_DIRECTORY[norm];

  if (norm.includes("old") && norm.includes("tech")) {
    return BUILDING_DIRECTORY["old technology building"];
  }
  const key = Object.keys(BUILDING_DIRECTORY).find(
    (k) => norm.includes(k) || k.includes(norm)
  );
  return key ? BUILDING_DIRECTORY[key] : { offices: [], rooms: [] };
}