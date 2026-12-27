CREATE TABLE IF NOT EXISTS story_schools (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL COMMENT '学校名称（唯一）',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_school_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO story_schools (id, name) VALUES (1, '默认学校');

CREATE TABLE IF NOT EXISTS story_users (
  id BIGINT NOT NULL AUTO_INCREMENT,
  school_id INT NOT NULL DEFAULT 1 COMMENT '关联 story_schools.id',
  school_name VARCHAR(64) NOT NULL DEFAULT '默认学校' COMMENT '学校名称冗余',
  real_name VARCHAR(64) NOT NULL COMMENT '姓名',
  username VARCHAR(64) NOT NULL COMMENT '登录用户名（学号/工号/账号，全局唯一）',
  password_hash VARCHAR(255) NOT NULL COMMENT '加盐哈希密码',
  sex VARCHAR(10) DEFAULT NULL COMMENT '性别',
  role ENUM('admin', 'teacher', 'student') NOT NULL COMMENT '角色',
  grade INT DEFAULT NULL COMMENT '年级（学生必填，如 1~12）',
  class_no INT DEFAULT NULL COMMENT '班级序号（学生必填，如 1~99）',
  classes JSON DEFAULT NULL COMMENT '班主任所带班级key数组，如 ["3-1"]',
  status TINYINT NOT NULL DEFAULT 0 COMMENT '0正常 1禁用',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_username (username),
  KEY idx_school_role (school_id, role),
  KEY idx_school_grade_class (school_id, grade, class_no),
  CONSTRAINT fk_user_school FOREIGN KEY (school_id) REFERENCES story_schools(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS story_classes (
  id BIGINT NOT NULL AUTO_INCREMENT,
  school_id INT NOT NULL DEFAULT 1,
  school_name VARCHAR(64) NOT NULL DEFAULT '默认学校',
  grade INT NOT NULL COMMENT '年级数字',
  class_no INT NOT NULL COMMENT '班级数字',
  class_key VARCHAR(32) NOT NULL COMMENT '标准key，如 3-1',
  class_name VARCHAR(64) NOT NULL COMMENT '中文显示名，如 三年级一班',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_school_grade_class (school_id, grade, class_no),
  KEY idx_class_key (class_key),
  CONSTRAINT fk_class_school FOREIGN KEY (school_id) REFERENCES story_schools(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS story_teacher_classes (
  id BIGINT NOT NULL AUTO_INCREMENT,
  teacher_id BIGINT NOT NULL COMMENT '关联 story_users.id (role=teacher)',
  class_id BIGINT NOT NULL COMMENT '关联 story_classes.id',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_teacher_class (teacher_id, class_id),
  KEY idx_class_id (class_id),
  CONSTRAINT fk_tc_teacher FOREIGN KEY (teacher_id) REFERENCES story_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tc_class FOREIGN KEY (class_id) REFERENCES story_classes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS story_submissions (
  id BIGINT NOT NULL AUTO_INCREMENT,
  student_id BIGINT NOT NULL COMMENT '关联 story_users.id (role=student)',
  school_id INT NOT NULL DEFAULT 1,
  grade INT NOT NULL,
  class_no INT NOT NULL,
  original_filename VARCHAR(255) NOT NULL COMMENT '学生上传的原始文件名',
  work_title VARCHAR(100) DEFAULT NULL COMMENT '学生填写的作品名称',
  stored_path VARCHAR(512) NOT NULL COMMENT '本地磁盘相对存储路径',
  mime_type VARCHAR(100) DEFAULT NULL,
  file_size INT NOT NULL COMMENT '字节数',
  status ENUM('pending', 'scoring', 'completed', 'failed') NOT NULL DEFAULT 'pending',
  total_score DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.score 总分',
  fyjzd DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.fyjzd 发音准确度加权分',
  fylld DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.fylld 发音流利度加权分',
  yydc DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.yydc 综合建议加权分',
  pron_accuracy DECIMAL(6,2) DEFAULT NULL COMMENT 'Response.PronAccuracy (0-100)',
  pron_fluency DECIMAL(6,4) DEFAULT NULL COMMENT 'Response.PronFluency (0-1)',
  suggested_score DECIMAL(6,2) DEFAULT NULL COMMENT 'Response.SuggestedScore (0-100)',
  transcript MEDIUMTEXT DEFAULT NULL COMMENT 'Analysis.Transcript 识别文本',
  analysis_json JSON DEFAULT NULL COMMENT 'Analysis 完整分析（长停顿、音高跨度等）',
  raw_response_json JSON DEFAULT NULL COMMENT 'story-soe 原始返回',
  error_message VARCHAR(500) DEFAULT NULL COMMENT '评分失败原因',
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  scored_at TIMESTAMP NULL DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_student_once (student_id),
  KEY idx_school_grade_class_status (school_id, grade, class_no, status),
  KEY idx_submitted_at (submitted_at),
  KEY idx_total_score (total_score),
  CONSTRAINT fk_sub_student FOREIGN KEY (student_id) REFERENCES story_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
