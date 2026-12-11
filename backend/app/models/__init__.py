# Alembic が全テーブルを見つけられるよう、モデルはすべてここで読み込む
from app.models.alt_answer import AltAnswer
from app.models.announcement import Announcement
from app.models.announcement_check import AnnouncementCheck
from app.models.announcement_first_exam_question import AnnouncementFirstExamQuestion
from app.models.announcement_learning import AnnouncementLearningRun, AnnouncementRecipient
from app.models.announcement_mock_exam import AnnouncementMockExam
from app.models.announcement_question import AnnouncementQuestion
from app.models.announcement_reviewer import AnnouncementAnswerAssignment, AnnouncementReviewer
from app.models.answer_log import AnswerLog
from app.models.app_setting import AppSetting
from app.models.blank import Blank
from app.models.blank_image import BlankImage
from app.models.choice import Choice
from app.models.exam_date import ExamDate
from app.models.experience_answer import ExperienceAnswer
from app.models.experience_format import ExperienceFormat
from app.models.explanation import Explanation
from app.models.field import Field
from app.models.first_exam import (
    FirstExamAnswerLog,
    FirstExamChoiceImage,
    FirstExamExplanationImage,
    FirstExamQuestion,
    FirstExamQuestionImage,
)
from app.models.key_point import KeyPoint
from app.models.learning_session import LearningSession
from app.models.login_session import LoginSession
from app.models.mock_exam import MockExam
from app.models.mock_exam_attempt import MockExamAttempt
from app.models.mock_exam_question import MockExamQuestion
from app.models.mock_exam_reviewer import MockExamReviewer
from app.models.mock_exam_section import MockExamItem, MockExamSection
from app.models.mock_question_feedback import MockQuestionFeedback
from app.models.peer_review import PeerReview
from app.models.question import Question
from app.models.question_image import QuestionImage
from app.models.question_mark import QuestionMark
from app.models.question_revision import QuestionRevision
from app.models.report import Report
from app.models.study_goal import StudyGoal
from app.models.study_period import StudyPeriod, StudyPeriodChange
from app.models.sub_question import SubQuestion
from app.models.subfield import Subfield
from app.models.user import User
from app.models.user_exam_date import UserExamDate

__all__ = [
    "AltAnswer",
    "Announcement",
    "AnnouncementAnswerAssignment",
    "AnnouncementCheck",
    "AnnouncementFirstExamQuestion",
    "AnnouncementLearningRun",
    "AnnouncementMockExam",
    "AnnouncementQuestion",
    "AnnouncementRecipient",
    "AnnouncementReviewer",
    "AnswerLog",
    "AppSetting",
    "Blank",
    "BlankImage",
    "Choice",
    "ExamDate",
    "ExperienceAnswer",
    "ExperienceFormat",
    "Explanation",
    "Field",
    "FirstExamAnswerLog",
    "FirstExamChoiceImage",
    "FirstExamExplanationImage",
    "FirstExamQuestion",
    "FirstExamQuestionImage",
    "KeyPoint",
    "LearningSession",
    "LoginSession",
    "MockExam",
    "MockExamAttempt",
    "MockExamItem",
    "MockExamQuestion",
    "MockExamReviewer",
    "MockExamSection",
    "MockQuestionFeedback",
    "PeerReview",
    "Question",
    "QuestionImage",
    "QuestionMark",
    "QuestionRevision",
    "Report",
    "StudyGoal",
    "StudyPeriod",
    "StudyPeriodChange",
    "SubQuestion",
    "Subfield",
    "User",
    "UserExamDate",
]
