import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('paperless_drive', '0001_initial'),
    ]

    operations = [
        # Drop the old tables directly — avoids SQLite constraint issues when
        # remaking tables with removed FK columns.
        migrations.RunSQL(
            sql=[
                "DROP TABLE IF EXISTS paperless_drive_processeddrivefile;",
                "DROP TABLE IF EXISTS paperless_drive_driverule_assign_tags;",
                "DROP TABLE IF EXISTS paperless_drive_driverule;",
            ],
            reverse_sql=migrations.RunSQL.noop,
        ),
        # Remove the ORM state for the deleted models without touching the DB.
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.DeleteModel(name='DriveRule'),
                migrations.DeleteModel(name='ProcessedDriveFile'),
            ],
            database_operations=[],
        ),
        migrations.CreateModel(
            name='DriveFile',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('file_id', models.CharField(max_length=255, verbose_name='Drive file ID')),
                ('name', models.CharField(max_length=1024, verbose_name='name')),
                ('mime_type', models.CharField(blank=True, default='', max_length=255, verbose_name='MIME type')),
                ('size', models.BigIntegerField(blank=True, null=True, verbose_name='size (bytes)')),
                ('modified_time', models.DateTimeField(blank=True, null=True, verbose_name='modified time')),
                ('web_view_link', models.URLField(blank=True, default='', max_length=1024, verbose_name='web view link')),
                ('account', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='files', to='paperless_drive.driveaccount', verbose_name='account')),
            ],
            options={
                'verbose_name': 'drive file',
                'verbose_name_plural': 'drive files',
                'ordering': ['name'],
            },
        ),
        migrations.AddConstraint(
            model_name='drivefile',
            constraint=models.UniqueConstraint(fields=('account', 'file_id'), name='paperless_drive_drivefile_unique_account_file'),
        ),
    ]
