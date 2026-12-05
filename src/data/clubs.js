/* Official club data reviewed against NIT Tiruchirappalli sources on 5 December 2026.
   Faculty advisors for clubs (AY 2025–2027) are transcribed from the Dean
   (Students' Welfare) notice dated 6 August 2026.
   IDs are stable keys for club-specific announcements and personal pins. */

const advisor = (name, department, email, phone) => ({ name, department, email, phone });

export const CLUB_SOURCE = {
  title: "Faculty Advisors for Clubs (AY 2025–2027)",
  authority: "Office of the Dean (Students' Welfare), NIT Tiruchirappalli",
  date: "6 August 2026",
  url: "https://www.nitt.edu/home/students/clubsnassocs/Faculty_Advisors_Clubs_2025-27.pdf",
  checkedOn: "5 December 2026",
};

export const CLUBS = [
  // TECHNICAL
  { id: "180dc", name: "180DC", category: "technical", advisors: [advisor("Dr. N. Maneesha", "HSS", "maneesha@nitt.edu", "8681041511")] },
  { id: "3d-aeromodelling", name: "3D Aeromodelling", category: "technical", advisors: [advisor("Dr. R. Prakash", "Mechanical Engineering", "rprakash@nitt.edu", "9444810545")] },
  { id: "delta-force", name: "Delta force", category: "technical", advisors: [advisor("Dr. A. Santhanavijayan", "CSE", "vijayana@nitt.edu", "9940839665")] },
  { id: "designers-consortium", name: "Designer's Consortium", category: "technical", advisors: [advisor("Dr. P. Prabu", "Civil Engineering", "prabu@nitt.edu", "9994435153")] },
  { id: "ever", name: "EVER", category: "technical", advisors: [advisor("Dr. Vinothkumar G", "MME", "vinothkumar@nitt.edu", "9345622864")] },
  { id: "graphique", name: "Graphique", category: "technical", advisors: [advisor("Dr. Matruprasad Rout", "Production Engineering", "matruprasad@nitt.edu", "9002319685")] },
  { id: "maximus", name: "Maximus", category: "technical", advisors: [advisor("Dr. P. Sudharsan", "ECE", "sudharsan@nitt.edu", "9486199640")] },
  { id: "nakshatra", name: "Nakshatra", category: "technical", advisors: [advisor("Dr. Thirukkumaran K", "Physics", "kkumaran@nitt.edu", "8310205064")] },
  { id: "psi-racing", name: "PSI Racing", category: "technical", advisors: [advisor("Dr. Ing Ashok Kumar Nallathambi", "Mechanical Engineering", "nashok@nitt.edu", "6383501906")] },
  { id: "research-scholars-forum", name: "Research Scholars Forum", category: "technical", advisors: [advisor("Dr. Gautam Singh", "Mathematics", "gautam@nitt.edu", "9884987312")] },
  { id: "rmi", name: "RMI", category: "technical", advisors: [advisor("Dr. Santosh Kumar Mishra", "Production Engineering", "santosh@nitt.edu", "8877115103")] },
  { id: "spider-rnd", name: "Spider R&D", category: "technical", advisors: [advisor("Dr. Rakesh Kumar Panda", "EEE", "rakeshp@nitt.edu", "9198278168")] },

  // CULTURAL
  { id: "aayaam", name: "Aayaam", category: "cultural", advisors: [advisor("Dr. Abhijit Das", "Mathematics", "abhijit@nitt.edu", "8093329659")] },
  { id: "akshara", name: "Akshara", category: "cultural", advisors: [advisor("Dr. Bukke Chandrababu Naik", "ECE", "chandrababu@nitt.edu", "7396065605")] },
  { id: "dance-troupe", name: "Dance Troupe", category: "cultural", advisors: [advisor("Dr. Prabha Mohandoss", "Civil Engineering", "prabham@nitt.edu", "9894575841")] },
  { id: "feeds", name: "Feeds", category: "cultural", advisors: [advisor("Dr. Janarthanan B", "Management Studies", "jana@nitt.edu", "9080783387")] },
  { id: "fine-arts", name: "Fine Arts", category: "cultural", advisors: [advisor("Dr. Sindhia L", "Computer Applications", "sindhia@nitt.edu", "9940220299")] },
  { id: "lakshya", name: "Lakshya", category: "cultural", advisors: [advisor("Dr. Aditya Kumar", "Energy & Environment", "adityakumar@nitt.edu", "8755910300")] },
  { id: "music-troupe", name: "Music Troupe", category: "cultural", advisors: [advisor("Dr. Raghavan R", "Civil Engineering", "raghavanr@nitt.edu", "9940449658")] },
  { id: "pixel-bug", name: "Pixel bug", category: "cultural", advisors: [advisor("Dr. Anu Kuriakose", "HSS", "anuk@nitt.edu", "8301099929")] },
  { id: "spic-macay", name: "Spic Macay", category: "cultural", advisors: [advisor("Dr. Arvind Kumar", "Architecture", "arvind@nitt.edu", "9022112208")] },
  { id: "tamil-mandram", name: "Tamil Mandram", category: "cultural", advisors: [advisor("Dr. S. Kayalvizhi", "EEE", "kayalvizhi@nitt.edu", "9790050752")] },
  { id: "tedx-nit-trichy", name: "TEDx NIT Trichy", category: "cultural", advisors: [advisor("Dr. V.K. Karthika", "HSS", "vkkarthika@nitt.edu", "9390821827")] },
  { id: "the-thespians-society", name: "The Thespians’ Society", category: "cultural", advisors: [advisor("Dr. Darshana O", "Civil Engineering", "darshana@nitt.edu", "8129941687")] },
  { id: "unscripted", name: "Unscripted", category: "cultural", advisors: [advisor("Dr. S. Yamini", "Management Studies", "syamini@nitt.edu", "9445371912")] },

  // SOCIAL
  { id: "akkara", name: "Akkara", category: "social", advisors: [advisor("Dr. Sovanjyoti Giri", "ECE", "sovanjyoti@nitt.edu", "9536899855")] },
  { id: "apekshaa", name: "Apekshaa", category: "social", advisors: [advisor("Dr. Josephine.R.L", "EEE", "josephinerl@nitt.edu", "9750541213")] },
  { id: "enrich", name: "Enrich", category: "social", advisors: [
    advisor("Dr. C. Arivazhagan", "Chemistry", "arivazhagan@nitt.edu", "8056672406"),
    advisor("Dr. R. Vishnu Priya", "CA", "vishnupriya@nitt.edu", "9486072557"),
  ] },
  { id: "ignitte", name: "Ignitte", category: "social", advisors: [advisor("Dr. R. Manjula", "Civil", "manju@nitt.edu", "9945305458")] },
  { id: "leap", name: "Leap", category: "social", advisors: [advisor("Ms. Keerti Manisha", "Architecture", "keerti@nitt.edu", "7999429820")] },
  { id: "omega-science-and-spirituality", name: "Omega Science and Spirituality", category: "social", advisors: [advisor("Dr. Laxman Mani Kanta Puppala", "MME", "laxmanmanikanta@nitt.edu", "8317575614")] },
  { id: "prakruti", name: "Prakruti", category: "social", advisors: [advisor("Dr. Pintu Kumar", "Production Engineering", "pintu@nitt.edu", "6202431305")] },
  { id: "pupil-for-pupil-committee", name: "Pupil for Pupil Committee", category: "social", advisors: [advisor("Dr. J Sevugan Rajkannu", "Civil Department", "sevugan@nitt.edu", "9629609803")] },
  { id: "surge-nitt", name: "Surge NITT", category: "social", advisors: [advisor("Dr. Malolan Sundararaman", "Management Studies", "malolan@nitt.edu", "8903383462")] },
  { id: "task-force", name: "Task Force", category: "social", advisors: [advisor("Associate Dean Students Welfare", "Mechanical Engineering", "adsw@nitt.edu", "6238050110")] },
];

export const CLUB_CATEGORIES = ["all", "technical", "cultural", "social"];
export const clubById = id => CLUBS.find(club => club.id === id);
