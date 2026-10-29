-- CreateIndex
CREATE UNIQUE INDEX "CurriculumTopic_schoolId_termId_subjectId_gradeId_title_key" ON "CurriculumTopic"("schoolId", "termId", "subjectId", "gradeId", "title");

