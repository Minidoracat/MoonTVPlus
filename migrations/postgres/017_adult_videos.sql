-- 本 fork 客製：播放紀錄和收藏記下是不是成人影片，沒開放或開著安全模式的人讀取時略過。
-- 空的代表不知道（舊資料），照舊顯示。
ALTER TABLE play_records ADD COLUMN IF NOT EXISTS is_adult INTEGER;
ALTER TABLE favorites ADD COLUMN IF NOT EXISTS is_adult INTEGER;
