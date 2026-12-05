import { pool } from "../config/database";

export async function startSessionQuestion(sessionQuestionId: number) {
  const result = await pool.query(
    `UPDATE session_questions sq
     SET started_at = NOW()
     FROM game_sessions gs
     WHERE sq.session_question_id = $1
       AND sq.session_id = gs.session_id
       AND gs.status = 'in_progress'
       AND sq.started_at IS NULL
     RETURNING
       sq.session_question_id,
       sq.session_id,
       sq.question_order,
       sq.time_limit,
       sq.started_at`,
    [sessionQuestionId],
  );

  if (result.rows.length === 0) {
    return { status: "QUESTION_NOT_AVAILABLE" };
  }

  return {
    status: "SUCCESS",
    question: result.rows[0],
  };
}
