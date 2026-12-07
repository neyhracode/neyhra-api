// Config web Firebase. Ini BUKAN rahasia (memang dipublikasikan ke browser).
// Ambil dari: Firebase Console -> Project settings -> General -> Your apps -> Web app -> SDK setup (Config).
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyB3edvo1c28UmJVnk6m5smKN59YFFIKyto",
  authDomain: "neyhraproject.firebaseapp.com",
  projectId: "neyhraproject",
  storageBucket: "neyhraproject.firebasestorage.app",
  messagingSenderId: "734507927470",
  appId: "1:734507927470:web:4be244d2ef9da34af32a3f",
  measurementId: "G-Y8DX2Q3423"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);