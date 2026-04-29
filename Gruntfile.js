module.exports = function(grunt) {

  require('load-grunt-tasks')(grunt);

  grunt.loadNpmTasks('grunt-contrib-clean');
  grunt.loadNpmTasks('grunt-ts');
  grunt.loadNpmTasks('grunt-tslint');
  grunt.loadNpmTasks('grunt-karma');

  grunt.initConfig({

    clean: ["dist/*"],

    ts: {
      dist: {
          src: ['src/**/*.ts', 'src/**/*.tsx'],
          dest: 'dist/',
          options: {
              rootDir: "src/",
              target: 'ES2018',
              module: 'commonjs',
              jsx: 'react',
              sourceMap: true,
              emitDecoratorMetadata: true,
              experimentalDecorators: true,
              removeComments: false,
              noImplicitAny: false,
              esModuleInterop: true,
              allowSyntheticDefaultImports: true,
              moduleResolution: "node",
              lib: ["dom", "es2018"],
              typeRoots: ["node_modules/@types"],
          }
      },
    },

    tslint: {
      source: { files: { src: ['src/**/*.ts', 'src/**/*.tsx'] }},
      options: { configuration: 'tslint.json' }
    },

    copy: {
      sources: {
        cwd: 'src',
        expand: true,
        src: ['**/*.html', '**/*.js'],
        dest: 'dist/'
      },
      staticContent: {
        expand: true,
        src: ['LICENSE', 'README.md', 'img/*', 'docs/*'],
        dest: 'dist/'
      },
      plugin: {
        src: [ 'plugin.json', 'README.md' ],
        dest: 'dist/'
      }
    },

    watch: {
      rebuild_all: {
        files: ['src/**/*', 'plugin.json'],
        tasks: ['default'],
        options: {spawn: false}
      }
    },

    karma: {
      test: {
        configFile: 'karma.conf.js'
      }
    },
  });

  grunt.registerTask('default', [
      'clean',
      'tslint',
      'copy:sources',
      'copy:plugin',
      'copy:staticContent',
      'ts:dist',
      'karma:test']);
};
