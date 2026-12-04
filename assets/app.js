import {createRoot} from "https://esm.sh/react-dom@18.2.0/client";
import {h} from "./api.js";
import {StudentApp} from "./student/StudentApp.js";
import {AdminApp} from "./admin/AdminApp.js";
import {TeacherApp} from "./teacher/TeacherApp.js";

const root = createRoot(document.getElementById('root'));
if (window.APP_MODE === 'student') {
    root.render(h(StudentApp, {studentId: window.STUDENT_ID}));
} else if (window.APP_MODE === 'teacher') {
    root.render(h(TeacherApp));
} else {
    root.render(h(AdminApp));
}
