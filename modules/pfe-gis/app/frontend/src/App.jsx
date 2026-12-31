import { Navigate, Route, Routes } from 'react-router-dom';
import { HOME, useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Applications from './pages/Applications.jsx';
import Catalog from './pages/Catalog.jsx';
import Defenses from './pages/Defenses.jsx';
import Files from './pages/Files.jsx';
import History from './pages/History.jsx';
import MyApplications from './pages/MyApplications.jsx';
import MyPfe from './pages/MyPfe.jsx';
import MyStudents from './pages/MyStudents.jsx';
import MySubjects from './pages/MySubjects.jsx';
import Overview from './pages/Overview.jsx';
import PlatformSignIn from './pages/PlatformSignIn.jsx';
import Report from './pages/Report.jsx';
import Review from './pages/Review.jsx';
import ScheduleDefense from './pages/ScheduleDefense.jsx';
import SignIn from './pages/SignIn.jsx';
import SubjectDetail from './pages/SubjectDetail.jsx';
import SubjectForm from './pages/SubjectForm.jsx';

// Only signed-in users with one of the given roles see the page.
function Only({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/sign-in" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME[user.role]} replace />;
  return children;
}

const TEACHER = ['ENSEIGNANT'];
const STUDENT = ['ETUDIANT'];
const ADMIN = ['ADMIN_PFE'];

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route
        path="/sign-in"
        element={user ? <Navigate to={HOME[user.role]} replace /> : <SignIn />}
      />
      <Route path="/sign-in/platform" element={<PlatformSignIn />} />
      <Route
        element={
          <Only>
            <Layout />
          </Only>
        }
      >
        <Route index element={<Navigate to={user ? HOME[user.role] : '/sign-in'} replace />} />
        <Route
          path="teacher/subjects"
          element={
            <Only roles={TEACHER}>
              <MySubjects />
            </Only>
          }
        />
        <Route
          path="teacher/subjects/new"
          element={
            <Only roles={TEACHER}>
              <SubjectForm />
            </Only>
          }
        />
        <Route
          path="teacher/subjects/:id"
          element={
            <Only roles={TEACHER}>
              <SubjectForm />
            </Only>
          }
        />
        <Route
          path="teacher/subjects/:id/applications"
          element={
            <Only roles={TEACHER}>
              <Applications />
            </Only>
          }
        />
        <Route
          path="teacher/students"
          element={
            <Only roles={TEACHER}>
              <MyStudents />
            </Only>
          }
        />
        <Route
          path="defenses"
          element={
            <Only roles={[...TEACHER, ...ADMIN]}>
              <Defenses />
            </Only>
          }
        />
        <Route
          path="admin/files"
          element={
            <Only roles={ADMIN}>
              <Files />
            </Only>
          }
        />
        <Route
          path="admin/files/:id/defense"
          element={
            <Only roles={ADMIN}>
              <ScheduleDefense />
            </Only>
          }
        />
        <Route
          path="admin/review"
          element={
            <Only roles={ADMIN}>
              <Review />
            </Only>
          }
        />
        <Route
          path="admin/review/:id"
          element={
            <Only roles={ADMIN}>
              <Review />
            </Only>
          }
        />
        <Route
          path="admin/overview"
          element={
            <Only roles={ADMIN}>
              <Overview />
            </Only>
          }
        />
        <Route
          path="admin/report"
          element={
            <Only roles={ADMIN}>
              <Report />
            </Only>
          }
        />
        <Route
          path="admin/history"
          element={
            <Only roles={ADMIN}>
              <History />
            </Only>
          }
        />
        <Route
          path="catalog"
          element={
            <Only roles={[...STUDENT, ...ADMIN]}>
              <Catalog />
            </Only>
          }
        />
        <Route
          path="catalog/:id"
          element={
            <Only roles={[...STUDENT, ...ADMIN]}>
              <SubjectDetail />
            </Only>
          }
        />
        <Route
          path="student/applications"
          element={
            <Only roles={STUDENT}>
              <MyApplications />
            </Only>
          }
        />
        <Route
          path="student/pfe"
          element={
            <Only roles={STUDENT}>
              <MyPfe />
            </Only>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
